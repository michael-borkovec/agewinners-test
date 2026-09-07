/**
 * Experimental Better Auth HTTP endpoint for the Cloudflare/D1 migration.
 * It is intentionally separate from the active Supabase authentication routes.
 */

import {
  CloudflareAuthUnavailableError,
  getCloudflareAuth,
} from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";

function unavailable(message: string) {
  return Response.json({ error: message }, { status: 503 });
}

async function handle(request: Request) {
  try {
    return getCloudflareAuth().handler(request);
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) {
      return unavailable(error.message);
    }
    throw error;
  }
}

export { handle as GET, handle as POST };
