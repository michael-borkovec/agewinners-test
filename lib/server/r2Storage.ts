/**
 * Server-side Cloudflare R2 object storage helpers.
 * Handles signed S3-compatible uploads/deletes and public URL construction.
 * Related modules: app/api/r2/storage/route.ts, lib/api/images.ts, lib/api/userProfiles.ts.
 */

import { createHash, createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

type R2Bucket = "post-images" | "avatars";

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl: string;
  prefix: string;
};

let localR2EnvCache: Record<string, string> | null = null;

function parseLocalEnv(contents: string) {
  const values: Record<string, string> = {};
  for (const line of contents.split(/\r?\n/u)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/u);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

function getLocalR2Env() {
  if (localR2EnvCache) return localR2EnvCache;
  const envPath = path.join(process.cwd(), ".env.r2.local");
  localR2EnvCache = existsSync(envPath) ? parseLocalEnv(readFileSync(envPath, "utf8")) : {};
  return localR2EnvCache;
}

function requiredEnv(name: string) {
  const value = process.env[name] ?? getLocalR2Env()[name];
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}

function getR2Config(): R2Config {
  return {
    accountId: requiredEnv("R2_ACCOUNT_ID"),
    accessKeyId: requiredEnv("R2_ACCESS_KEY_ID"),
    secretAccessKey: requiredEnv("R2_SECRET_ACCESS_KEY"),
    bucket: requiredEnv("R2_BUCKET"),
    publicBaseUrl: requiredEnv("R2_PUBLIC_BASE_URL").replace(/\/+$/u, ""),
    prefix: (process.env.R2_PUBLIC_PREFIX ?? getLocalR2Env().R2_PUBLIC_PREFIX ?? "media").replace(/^\/+|\/+$/gu, ""),
  };
}

function sha256Hex(value: string | Buffer | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

function hmacBuffer(key: string | Buffer, value: string) {
  return createHmac("sha256", key).update(value).digest();
}

function hmacHex(key: string | Buffer, value: string) {
  return createHmac("sha256", key).update(value).digest("hex");
}

function amzDate(date = new Date()) {
  const long = date.toISOString().replace(/[:-]|\.\d{3}/gu, "");
  return { long, short: long.slice(0, 8) };
}

function encodeKeyPath(key: string) {
  return key
    .split("/")
    .map((segment) =>
      encodeURIComponent(segment).replace(/[!'()*]/gu, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`),
    )
    .join("/");
}

function signR2Request(params: {
  method: "PUT" | "DELETE";
  key: string;
  payloadHash: string;
  contentType?: string | null;
}) {
  const config = getR2Config();
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const encodedPath = `/${config.bucket}/${encodeKeyPath(params.key)}`;
  const { long: xAmzDate, short: dateStamp } = amzDate();
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const headers: Record<string, string> = {
    host,
    "x-amz-content-sha256": params.payloadHash,
    "x-amz-date": xAmzDate,
  };
  if (params.contentType) headers["content-type"] = params.contentType;

  const signedHeaderNames = Object.keys(headers).sort();
  const canonicalHeaders = signedHeaderNames.map((name) => `${name}:${headers[name].trim().replace(/\s+/gu, " ")}\n`).join("");
  const signedHeaders = signedHeaderNames.join(";");
  const canonicalRequest = [params.method, encodedPath, "", canonicalHeaders, signedHeaders, params.payloadHash].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", xAmzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmacBuffer(Buffer.from(`AWS4${config.secretAccessKey}`, "utf8"), dateStamp);
  const kRegion = hmacBuffer(kDate, "auto");
  const kService = hmacBuffer(kRegion, "s3");
  const kSigning = hmacBuffer(kService, "aws4_request");
  const signature = hmacHex(kSigning, stringToSign);

  return {
    url: `https://${host}${encodedPath}`,
    headers: {
      ...headers,
      authorization:
        `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

export function r2ObjectKey(bucket: R2Bucket, storagePath: string) {
  const config = getR2Config();
  const safePath = storagePath.replace(/^\/+|\/+$/gu, "");
  return [config.prefix, bucket, safePath].filter(Boolean).join("/");
}

export function r2PublicUrl(bucket: R2Bucket, storagePath: string) {
  return `${getR2Config().publicBaseUrl}/${r2ObjectKey(bucket, storagePath)}`;
}

export async function uploadR2Object(params: {
  bucket: R2Bucket;
  storagePath: string;
  bytes: Buffer;
  contentType?: string | null;
}) {
  const key = r2ObjectKey(params.bucket, params.storagePath);
  const payloadHash = sha256Hex(params.bytes);
  const signed = signR2Request({
    method: "PUT",
    key,
    payloadHash,
    contentType: params.contentType || "application/octet-stream",
  });

  const response = await fetch(signed.url, {
    method: "PUT",
    headers: signed.headers,
    body: new Uint8Array(params.bytes),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`R2 upload failed (${response.status}): ${body.slice(0, 300)}`);
  }

  return {
    key,
    publicUrl: r2PublicUrl(params.bucket, params.storagePath),
  };
}

export async function deleteR2Object(params: { bucket: R2Bucket; storagePath: string }) {
  const key = r2ObjectKey(params.bucket, params.storagePath);
  const signed = signR2Request({
    method: "DELETE",
    key,
    payloadHash: sha256Hex(""),
  });

  const response = await fetch(signed.url, {
    method: "DELETE",
    headers: signed.headers,
  });

  if (!response.ok && response.status !== 404) {
    const body = await response.text().catch(() => "");
    throw new Error(`R2 delete failed (${response.status}): ${body.slice(0, 300)}`);
  }
}

export async function deleteR2Objects(bucket: R2Bucket, storagePaths: string[]) {
  const uniquePaths = Array.from(new Set(storagePaths.map((path) => path.trim()).filter(Boolean)));
  const failures: string[] = [];

  for (const storagePath of uniquePaths) {
    try {
      await deleteR2Object({ bucket, storagePath });
    } catch (error) {
      failures.push(`${storagePath}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return failures;
}
