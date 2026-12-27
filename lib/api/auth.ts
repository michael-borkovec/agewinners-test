/**
 * File purpose
 * - Supabase Auth helpers for sign up, sign in, sign out, and password recovery.
 * - Sends mandatory registration metadata and the email confirmation redirect target.
 * - Related APIs, components, or modules
 *   - app/register/page.tsx
 *   - app/forgot-password/page.tsx
 *   - app/reset-password/page.tsx
 */

import type { Provider } from "@supabase/supabase-js";
import {
  isCloudflareBackend,
  requestCloudflarePasswordReset,
  resetCloudflarePassword,
  sendCloudflareMagicLink,
  signInWithCloudflareEmail,
  signInWithCloudflareSocial,
  signOutCloudflare,
  signUpWithCloudflareEmail,
} from "@/lib/cloudflare/client-auth";

const EMAIL_CONFIRM_REDIRECT =
  process.env.NEXT_PUBLIC_EMAIL_CONFIRM_REDIRECT ?? "http://localhost:3000/auth/callback";
const PASSWORD_RESET_REDIRECT =
  process.env.NEXT_PUBLIC_PASSWORD_RESET_REDIRECT ?? "http://localhost:3000/reset-password";

type SocialAuthProvider = Extract<Provider, "google" | "azure">;

/** Keep the legacy client out of the Cloudflare Worker path. */
async function getLegacySupabase() {
  return (await import("@/lib/supabaseClient")).supabase;
}

function getBrowserRedirect(pathname: "/auth/callback" | "/reset-password") {
  if (typeof window !== "undefined") return `${window.location.origin}${pathname}`;
  return pathname === "/auth/callback" ? EMAIL_CONFIRM_REDIRECT : PASSWORD_RESET_REDIRECT;
}

/**
 * Sign up with email + password + mandatory DOB.
 * DOB is stored in auth metadata so the backend can copy it into public.user_profiles.
 */
export async function signUpWithEmail(params: {
  email: string;
  password: string;
  dateOfBirth: string;
  referralSource?:string;
  referralSlug?: string | null;
}): Promise<{ user: { id: string } | null }> {
  const { email, password, dateOfBirth, referralSlug } = params;

  if (isCloudflareBackend) {
    await signUpWithCloudflareEmail({ email, password, dateOfBirth, referralSlug,referralSource:params.referralSource });
    return { user: null };
  }

  const supabase = await getLegacySupabase();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: getBrowserRedirect("/auth/callback"),
      data: {
        date_of_birth: dateOfBirth,
        referral_slug: referralSlug || undefined,
      },
    },
  });

  if (error) {
    throw new Error(error.message);
  }

  return { user: data.user ? { id: data.user.id } : null };
}

export async function signInWithEmail(params: { email: string; password: string }): Promise<void> {
  if (isCloudflareBackend) {
    await signInWithCloudflareEmail(params.email, params.password);
    return;
  }
  const supabase = await getLegacySupabase();
  const { error } = await supabase.auth.signInWithPassword({
    email: params.email,
    password: params.password,
  });

  if (error) {
    throw new Error(error.message);
  }
}

/** Start a Google or Microsoft OAuth login. The callback completes the PKCE exchange. */
export async function signInWithSocialProvider(provider: SocialAuthProvider): Promise<void> {
  if (isCloudflareBackend) {
    await signInWithCloudflareSocial(provider === "azure" ? "microsoft" : "google");
    return;
  }
  const supabase = await getLegacySupabase();
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: getBrowserRedirect("/auth/callback"),
      scopes: provider === "azure" ? "email" : "openid email profile",
    },
  });

  if (error) throw new Error(error.message);
}

/** Send a passwordless login link to an existing user's email address. */
export async function sendMagicLink(email: string): Promise<void> {
  if (isCloudflareBackend) {
    await sendCloudflareMagicLink(email);
    return;
  }
  const supabase = await getLegacySupabase();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: getBrowserRedirect("/auth/callback") },
  });

  if (error) throw new Error(error.message);
}

export async function requestPasswordReset(email: string): Promise<void> {
  if (isCloudflareBackend) {
    await requestCloudflarePasswordReset(email);
    return;
  }
  const supabase = await getLegacySupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: getBrowserRedirect("/reset-password"),
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function updatePassword(newPassword: string): Promise<void> {
  if (isCloudflareBackend) {
    const token = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("token");
    if (!token) throw new Error("Odkaz pro změnu hesla je neúplný nebo již neplatí.");
    await resetCloudflarePassword(token, newPassword);
    return;
  }
  const supabase = await getLegacySupabase();
  const { error } = await supabase.auth.updateUser({ password: newPassword });

  if (error) {
    throw new Error(error.message);
  }
}

export async function signOut(): Promise<void> {
  if (isCloudflareBackend) {
    await signOutCloudflare();
    return;
  }
  const supabase = await getLegacySupabase();
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw new Error(error.message);
  }
}
