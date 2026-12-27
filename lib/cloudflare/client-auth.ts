/**
 * File purpose
 * - Browser helpers for the isolated Better Auth / Cloudflare authentication path.
 * - Related APIs, components, or modules
 *   - app/api/cloudflare-auth/[...all]/route.ts
 *   - components/AuthShell.tsx
 */

export const isCloudflareBackend = process.env.NEXT_PUBLIC_AW_BACKEND === "cloudflare";
export const CLOUDFLARE_AUTH_CHANGED_EVENT = "aw:cloudflare-auth-changed";

type CloudflareUser = { id: string; email: string; emailVerified?: boolean };
type CloudflareAuthResponse = { message?: string; error?: string; user?: CloudflareUser; url?: string };
export type CloudflareBrowserSession = { user: CloudflareUser };

async function request(path: string, init?: RequestInit) {
  const response = await fetch(`/api/cloudflare-auth${path}`, { credentials: "include", ...init });
  const data = await response.json().catch(() => null) as CloudflareAuthResponse | null;
  if (!response.ok) throw new Error(data?.message ?? data?.error ?? "Přihlášení se nepodařilo ověřit.");
  return data;
}

export async function signInWithCloudflareEmail(email: string, password: string) {
  await request("/sign-in/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, rememberMe: false }) });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CLOUDFLARE_AUTH_CHANGED_EVENT));
  }
}

export async function signInWithCloudflareSocial(provider: "google" | "microsoft") {
  const callbackURL = typeof window === "undefined" ? "/" : `${window.location.origin}/`;
  const data = await request("/sign-in/social", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider, callbackURL }),
  });
  if (!data?.url) throw new Error("Přihlášení přes externí účet se nepodařilo zahájit.");
  window.location.assign(data.url);
}

export async function sendCloudflareMagicLink(email: string) {
  const callbackURL = typeof window === "undefined" ? "/" : `${window.location.origin}/`;
  await request("/sign-in/magic-link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, callbackURL }),
  });
}

export async function requestCloudflarePasswordReset(email: string) {
  const redirectTo = typeof window === "undefined" ? "/reset-password" : `${window.location.origin}/reset-password`;
  await request("/request-password-reset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, redirectTo }),
  });
}

export async function resetCloudflarePassword(token: string, newPassword: string) {
  await request("/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, newPassword }),
  });
}

/** Start email verification for a new AW account. */
export async function signUpWithCloudflareEmail(params: {
  email: string;
  password: string;
  dateOfBirth: string;
  referralSource?:string;
  referralSlug?: string | null;
}) {
  await request("/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: params.email,
      password: params.password,
      name: "AgeWinners uživatel",
      dateOfBirth: params.dateOfBirth,
      referralSlug: params.referralSlug,
      referralSource:params.referralSource,
      callbackURL: "/onboarding",
    }),
  });
}

export async function getCloudflareBrowserSession(): Promise<CloudflareBrowserSession | null> {
  const response = await fetch("/api/cloudflare-auth/get-session", { credentials: "include" });
  if (response.status === 401) return null;
  if (!response.ok) return null;
  const data = await response.json().catch(() => null) as { user?: CloudflareUser } | null;
  return data?.user?.id ? { user: data.user } : null;
}

/**
 * Better Auth requires a JSON request body even when sign-out takes no input.
 * Without it the Worker rejects the request before it can expire the session
 * cookies, leaving the user apparently unable to log out.
 */
export async function signOutCloudflare() {
  await request("/sign-out", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
}
