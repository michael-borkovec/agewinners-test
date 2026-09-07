/**
 * Worker-runtime access to the isolated Better Auth instance.
 * Validates fail-closed Cloudflare bindings and creates request-scoped auth state.
 */

import { env } from "cloudflare:workers";
import { createCloudflareAuth } from "@/lib/cloudflare/auth";
import { isCloudflareAccountActive } from "@/lib/cloudflare/profile-repository";

export class CloudflareAuthUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CloudflareAuthUnavailableError";
  }
}

export function getCloudflareAuth() {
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
    trustedOrigins: [baseURL],
    requireEmailVerification:
      env.BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION !== "false",
    allowUserCreation: env.CLOUDFLARE_AUTH_ALLOW_SIGN_UP === "true",
    canCreateSession: (userId) => isCloudflareAccountActive(env.DB, userId),
  });
}

export async function getCloudflareSession(request: Request) {
  return getCloudflareAuth().api.getSession({ headers: request.headers });
}
