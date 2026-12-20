/**
 * Client-side wrapper for authenticated R2 storage API routes.
 * Provides upload/delete helpers while keeping R2 credentials on the server.
 * Related API route: app/api/r2/storage/route.ts.
 */

import { isJsonObject } from "@/lib/json-object";
import { supabase } from "@/lib/supabaseClient";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";

type StorageBucket = "post-images" | "avatars";

async function getAccessToken() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);
  const token = data.session?.access_token;
  if (!token) throw new Error("Uživatel není přihlášen.");
  return token;
}

export async function uploadR2File(params: {
  bucket: StorageBucket;
  path: string;
  file: File;
}): Promise<{ storagePath: string; publicUrl: string; r2Key: string }> {
  const form = new FormData();
  form.set("bucket", params.bucket);
  form.set("path", params.path);
  form.set("file", params.file);

  const token = isCloudflareBackend ? null : await getAccessToken();
  const response = await fetch(isCloudflareBackend ? "/api/cloudflare/storage" : "/api/r2/storage", {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(String((isJsonObject(data) ? data.error : null) ?? `R2 upload failed (${response.status})`));
  }

  if (!isJsonObject(data) || typeof data.storagePath !== "string" || !data.storagePath ||
      typeof data.r2Key !== "string" || !data.r2Key || (data.publicUrl != null && typeof data.publicUrl !== "string")) {
    throw new Error("Neplatná odpověď úložiště při nahrávání.");
  }
  return {
    storagePath: String(data.storagePath),
    publicUrl: String(data.publicUrl ?? ""),
    r2Key: String(data.r2Key),
  };
}

export async function deleteR2Files(params: { bucket: StorageBucket; paths: string[] }) {
  const paths = params.paths.map((path) => path.trim()).filter(Boolean);
  if (paths.length === 0) return;

  const token = isCloudflareBackend ? null : await getAccessToken();
  const response = await fetch(isCloudflareBackend ? "/api/cloudflare/storage" : "/api/r2/storage", {
    method: "DELETE",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ bucket: params.bucket, paths }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(String((isJsonObject(data) ? data.error : null) ?? `R2 delete failed (${response.status})`));
  }

  if (!isJsonObject(data) || data.ok === false || (data.failures !== undefined && !Array.isArray(data.failures)) || (data.ok !== true && !Array.isArray(data.failures))) {
    throw new Error("Úložiště nepotvrdilo smazání.");
  }
  if (Array.isArray(data.failures) && data.failures.length > 0) {
    throw new Error(String(data.failures[0]));
  }
}
