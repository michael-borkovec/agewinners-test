/**
 * Experimental Better Auth HTTP endpoint for the Cloudflare/D1 migration.
 * It is intentionally separate from the active Supabase authentication routes.
 */

import {sourceOf} from "@/lib/social/sources";
import {
  CloudflareAuthUnavailableError,
  DEMO_EMAIL,
  getCloudflareAuth,
} from "@/lib/cloudflare/runtime-auth";
import { env, waitUntil } from "cloudflare:workers";
import { isResendEmailConfigured, sendRegistrationNotice } from "@/lib/cloudflare/email";
import { isAgeWithinAwRange } from "@/lib/cloudflare/registration";

export const runtime = "edge";

function unavailable(message: string) {
  return Response.json({ error: message }, { status: 503 });
}

async function handle(request: Request) {
  try {
    const action = new URL(request.url).pathname.split("/api/cloudflare-auth/")[1];
    if (request.method === "POST" && action === "sign-up/email") {
      if (env.CLOUDFLARE_AUTH_ALLOW_SIGN_UP !== "true") {
        return Response.json({ error: "Veřejná registrace je momentálně uzavřená." }, { status: 403 });
      }
      if (!isResendEmailConfigured()) return unavailable("Ověření e-mailu je dočasně nedostupné.");
      const payload = await request.clone().json().catch(() => null) as {
        email?: unknown; dateOfBirth?: unknown; referralSlug?: unknown;referralSource?: unknown;
      } | null;
      if (typeof payload?.email === "string" && payload.email.trim().toLowerCase() === DEMO_EMAIL) {
        return Response.json({ error: "Tato adresa je vyhrazená pro DEMO." }, { status: 403 });
      }
      if (!isAgeWithinAwRange(payload?.dateOfBirth)) {
        return Response.json({ error: "Datum narození musí odpovídat věku od 16 do 116 let." }, { status: 400 });
      }
      const referralSlug = typeof payload.referralSlug === "string" ? payload.referralSlug.trim().toLowerCase() : "";
      let accountCreated = false;
      const registrationAuth = getCloudflareAuth({
        dateOfBirth: payload.dateOfBirth,
        referralSource:sourceOf(payload.referralSource),
        referralSlug: /^[a-z]{6,10}$/.test(referralSlug) ? referralSlug : null,
      }, () => {
        accountCreated = true;
      });
      const session = await registrationAuth.api.getSession({ headers: request.headers });
      if (session?.user.email.toLowerCase() === DEMO_EMAIL) {
        return Response.json({ error: "Pro vytvoření účtu se nejdříve odhlas z DEMO režimu." }, { status: 403 });
      }
      const response = await registrationAuth.handler(request);
      if (response.ok && accountCreated) {
        waitUntil(sendRegistrationNotice().catch((error: unknown) => {
          console.error("Upozornění na novou registraci selhalo.", error instanceof Error ? error.message : "Neznámá chyba");
        }));
      }
      return response;
    }
    const auth = getCloudflareAuth();
    // A lingering demo session must not block switching to a real account.
    // These are sign-in endpoints only; linking providers and account mutations
    // remain subject to the demo guard. Better Auth still validates OAuth state.
    const isAccountEntry = action === "get-session"
      || action === "sign-out"
      || action === "sign-in/email"
      || (request.method === "POST" && action === "sign-in/social")
      || ((request.method === "GET" || request.method === "POST")
        && (action === "callback/google" || action === "callback/microsoft"));
    if (!isAccountEntry) {
      const session = await auth.api.getSession({ headers: request.headers });
      if (session?.user.email.toLowerCase() === DEMO_EMAIL) {
        return Response.json({ error: "Tato akce v DEMU není dostupná." }, { status: 403 });
      }
    }
    return auth.handler(request);
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) {
      return unavailable(error.message);
    }
    throw error;
  }
}

export { handle as GET, handle as POST };
