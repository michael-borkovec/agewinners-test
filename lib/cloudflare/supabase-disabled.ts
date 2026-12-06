/**
 * Cloudflare-only compatibility guard.
 * Prevents accidental runtime access to legacy Supabase clients in the Worker build.
 * Related: vite.config.ts aliases legacy client modules here for vinext only.
 */

const message =
  "This AgeWinners Cloudflare build cannot use Supabase. Use the matching /api/cloudflare endpoint instead.";

const disabledClient: Record<PropertyKey, unknown> = new Proxy(function disabledSupabaseClient() {
  throw new Error(message);
}, {
  get(_target, property) {
    // Avoid thenable behaviour when tooling only inspects the exported value.
    if (property === "then") return undefined;
    return disabledClient;
  },
  apply() {
    throw new Error(message);
  },
}) as unknown as Record<PropertyKey, unknown>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- preserves legacy call-site types in the Worker-only guard.
export const supabase = disabledClient as any;

export function getSupabaseAdmin() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see the exported guard above.
  return disabledClient as any;
}

export function createClient() {
  throw new Error(message);
}

export function createBrowserClient() {
  throw new Error(message);
}

export function createServerClient() {
  throw new Error(message);
}
