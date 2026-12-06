/**
 * Worker-runtime access to the isolated Better Auth instance.
 * Validates fail-closed Cloudflare bindings and creates request-scoped auth state.
 */

import { env } from "cloudflare:workers";
import { isDemoEmail } from "@/lib/demo-account";
import { createCloudflareAuth } from "@/lib/cloudflare/auth";
import { isResendEmailConfigured, sendAuthenticationEmail } from "@/lib/cloudflare/email";
import { isCloudflareAccountActive } from "@/lib/cloudflare/profile-repository";
import { saveCloudflareRegistration, type CloudflareRegistration } from "@/lib/cloudflare/registration";

export class CloudflareAuthUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CloudflareAuthUnavailableError";
  }
}

/** Build the explicit browser origins Better Auth may use for return URLs. */
function getTrustedOrigins(baseURL: string, configuredOrigins?: string) {
  const origins = new Set([baseURL]);

  for (const value of (configuredOrigins ?? "").split(",")) {
    const candidate = value.trim();
    if (!candidate) continue;
    try {
      origins.add(new URL(candidate).origin);
    } catch {
      // Ignore malformed optional entries; the configured base URL remains fail-closed.
    }
  }

  return [...origins];
}

export function getCloudflareAuth(registration?: CloudflareRegistration, onRegistrationSaved?: () => void) {
  if (env.CLOUDFLARE_AUTH_ENABLED !== "true") {
    throw new CloudflareAuthUnavailableError("Cloudflare authentication is disabled.");
  }

  const secret = env.BETTER_AUTH_SECRET;
  const configuredURL = env.BETTER_AUTH_URL?.trim();
  if (!secret || secret.length < 32 || !configuredURL) {
    throw new CloudflareAuthUnavailableError("Cloudflare authentication is not configured.");
  }

  let baseURL: string;
  try {
    baseURL = new URL(configuredURL).origin;
  } catch {
    throw new CloudflareAuthUnavailableError("Cloudflare authentication URL is invalid.");
  }

  return createCloudflareAuth({
    database: env.DB,
    secret,
    baseURL,
    trustedOrigins: getTrustedOrigins(baseURL, env.BETTER_AUTH_TRUSTED_ORIGINS),
    requireEmailVerification:
      env.BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION !== "false",
    allowUserCreation: Boolean(registration) && env.CLOUDFLARE_AUTH_ALLOW_SIGN_UP === "true",
    onUserCreated: registration ? async (userId) => {
      await saveCloudflareRegistration(env.DB, userId, registration);
      onRegistrationSaved?.();
    } : undefined,
    canCreateSession: (userId) => isCloudflareAccountActive(env.DB, userId),
    ...(isResendEmailConfigured()
      ? {
          sendVerificationEmail: ({ email, url }) => sendAuthenticationEmail({
            to: email,
            subject: "Potvrďte e-mail pro AgeWinners",
            intro: "Potvrďte prosím svou e-mailovou adresu.",
            actionLabel: "Potvrdit e-mail",
            actionUrl: url,
            expiryMinutes: 60,
          }),
          sendResetPassword: ({ email, url }) => sendAuthenticationEmail({
            to: email,
            subject: "Obnova hesla pro AgeWinners",
            intro: "Požádali jste o nastavení nového hesla.",
            actionLabel: "Nastavit nové heslo",
            actionUrl: url,
            expiryMinutes: 60,
          }),
          sendMagicLink: ({ email, url }) => sendAuthenticationEmail({
            to: email,
            subject: "Váš přihlašovací odkaz pro AgeWinners",
            intro: "Tento odkaz vás bezpečně přihlásí do AgeWinners.",
            actionLabel: "Přihlásit se",
            actionUrl: url,
            expiryMinutes: 10,
          }),
        }
      : {}),
    socialProviders: {
      ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
        : {}),
      ...(env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET
        ? { microsoft: { clientId: env.MICROSOFT_CLIENT_ID, clientSecret: env.MICROSOFT_CLIENT_SECRET } }
        : {}),
    },
  });
}

export { DEMO_EMAIL } from "@/lib/demo-account";

export async function getCloudflareDemoSession(request: Request) {
  const session = await getCloudflareAuth().api.getSession({ headers: request.headers });
  return session && isDemoEmail(session.user.email) && session.user.emailVerified
    && await isCloudflareAccountActive(env.DB, session.user.id) ? session : null;
}

export async function getCloudflareSession(request: Request) {
  const session = await getCloudflareAuth().api.getSession({ headers: request.headers });
  return isDemoEmail(session?.user.email) ? null : session;
}

/** Resolve an active, non-staff AI persona from the demo session's browser selection. */
export async function getCloudflareDemoPersona(request: Request, selection?: string | null) {
  const userId = selection ?? request.headers.get("cookie")
    ?.match(/(?:^|;\s*)aw_demo_persona=([a-f0-9-]{36})(?:;|$)/i)?.[1];
  if (!userId || !/^[a-f0-9-]{36}$/i.test(userId)) return null;
  return env.DB.prepare(`SELECT user_id AS id,display_name AS name FROM user_profiles
    WHERE user_id=? AND is_ai_test_user=1 AND account_status='active'
    AND COALESCE(role,'user') NOT IN ('admin','moderator')`)
    .bind(userId).first<{id:string;name:string}>();
}

/** Explicit opt-in for audited read handlers. Write handlers use getCloudflareSession. */
export async function getCloudflareReadSession(request: Request) {
  const session = await getCloudflareAuth().api.getSession({headers:request.headers});
  if (!session || !isDemoEmail(session.user.email)) return session;
  if (request.method !== "GET" || !session.user.emailVerified
    || !await isCloudflareAccountActive(env.DB,session.user.id)) return null;
  const persona = await getCloudflareDemoPersona(request);
  return persona ? {...session,user:{...session.user,id:persona.id,name:persona.name}} : null;
}
