/**
 * File purpose
 * - Browser helpers for the isolated Better Auth / Cloudflare authentication path.
 * - Related APIs, components, or modules
 *   - app/api/cloudflare-auth/[...all]/route.ts
 *   - components/AuthShell.tsx
 */

export const isCloudflareBackend = process.env.NEXT_PUBLIC_AW_BACKEND === "cloudflare";

type CloudflareUser = { id: string; email: string; emailVerified?: boolean };
export type CloudflareBrowserSession = { user: CloudflareUser };

async function request(path: string, init?: RequestInit) {
  const response = await fetch(`/api/cloudflare-auth${path}`, { credentials: "include", ...init });
  const data = await response.json().catch(() => null) as { message?: string; error?: string; user?: CloudflareUser } | null;
  if (!response.ok) throw new Error(data?.message ?? data?.error ?? "Přihlášení se nepodařilo ověřit.");
  return data;
}

export async function signInWithCloudflareEmail(email: string, password: string) {
  await request("/sign-in/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, rememberMe: false }) });
}

export async function getCloudflareBrowserSession(): Promise<CloudflareBrowserSession | null> {
  const response = await fetch("/api/cloudflare-auth/get-session", { credentials: "include" });
  if (response.status === 401) return null;
  if (!response.ok) return null;
  const data = await response.json().catch(() => null) as { user?: CloudflareUser } | null;
  return data?.user?.id ? { user: data.user } : null;
}

export async function signOutCloudflare() { await request("/sign-out", { method: "POST" }); }
