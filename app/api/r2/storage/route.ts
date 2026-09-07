/**
 * Authenticated R2 storage endpoint for browser uploads and owner-scoped deletes.
 * Keeps R2 secret keys server-side while client code stores returned public URLs in Supabase DB.
 * Related modules: lib/server/r2Storage.ts, lib/api/images.ts, lib/api/postStories.ts, lib/api/userProfiles.ts.
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { deleteR2Objects, uploadR2Object } from "@/lib/server/r2Storage";

export const runtime = "nodejs";

type AllowedBucket = "post-images" | "avatars";

const ALLOWED_BUCKETS = new Set<AllowedBucket>(["post-images", "avatars"]);

function jsonError(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

async function getAuthenticatedUserId(req: NextRequest) {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1] ?? "";
  if (!token) return { userId: null, error: "missing_token" };

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return { userId: null, error: "missing_supabase_env" };

  const client = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.id) return { userId: null, error: "invalid_token" };

  return { userId: data.user.id, error: null };
}

function isAllowedBucket(value: unknown): value is AllowedBucket {
  return ALLOWED_BUCKETS.has(String(value) as AllowedBucket);
}

function isOwnerScopedPath(path: string, userId: string) {
  const normalized = path.replace(/^\/+/u, "");
  return normalized === userId || normalized.startsWith(`${userId}/`);
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedUserId(req);
  if (!auth.userId) return jsonError(auth.error ?? "unauthorized", 401);

  const form = await req.formData();
  const bucket = String(form.get("bucket") ?? "");
  const storagePath = String(form.get("path") ?? "").replace(/^\/+|\/+$/gu, "");
  const file = form.get("file");

  if (!isAllowedBucket(bucket)) return jsonError("invalid_bucket");
  if (!storagePath || storagePath.includes("..")) return jsonError("invalid_path");
  if (!isOwnerScopedPath(storagePath, auth.userId)) return jsonError("path_must_start_with_user_id", 403);
  if (!(file instanceof File)) return jsonError("missing_file");

  const bytes = Buffer.from(await file.arrayBuffer());
  const uploaded = await uploadR2Object({
    bucket,
    storagePath,
    bytes,
    contentType: file.type || "application/octet-stream",
  });

  return NextResponse.json({
    storagePath,
    publicUrl: uploaded.publicUrl,
    r2Key: uploaded.key,
  });
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthenticatedUserId(req);
  if (!auth.userId) return jsonError(auth.error ?? "unauthorized", 401);

  const body = (await req.json().catch(() => null)) as { bucket?: unknown; paths?: unknown } | null;
  const bucket = String(body?.bucket ?? "");
  const paths = Array.isArray(body?.paths) ? body.paths.map((path) => String(path ?? "").replace(/^\/+|\/+$/gu, "")) : [];

  if (!isAllowedBucket(bucket)) return jsonError("invalid_bucket");
  if (paths.some((path) => !path || path.includes(".."))) return jsonError("invalid_path");
  if (paths.some((path) => !isOwnerScopedPath(path, auth.userId))) return jsonError("path_must_start_with_user_id", 403);

  const failures = await deleteR2Objects(bucket, paths);
  return NextResponse.json({ ok: failures.length === 0, failures });
}
