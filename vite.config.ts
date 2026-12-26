/**
 * Vite/vinext build configuration for Cloudflare Workers.
 * Connects the Next.js application to Worker runtime bindings and cache.
 */

import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import { cdnAdapter } from "@vinext/cloudflare/cache/cdn-adapter";

const cloudflareSupabaseGuard = fileURLToPath(
  new URL("./lib/cloudflare/supabase-disabled.ts", import.meta.url),
);

function isLegacyApiRoute(id: string) {
  const normalized = id.replaceAll("\\", "/");
  return normalized.includes("/app/api/")
    && !normalized.includes("/app/api/cloudflare/")
    && !normalized.includes("/app/api/cloudflare-auth/");
}

const cloudflareLegacyApiRouteSource = `
const unavailable = () => Response.json(
  { error: "Tato historická API cesta není v Cloudflare verzi dostupná. Použijte odpovídající /api/cloudflare endpoint." },
  { status: 410 },
);
export const GET = unavailable;
export const POST = unavailable;
export const PUT = unavailable;
export const PATCH = unavailable;
export const DELETE = unavailable;
`;

export default defineConfig({
  // This applies only to the vinext/Worker bundle. The regular Next.js dev
  // server keeps its existing Supabase configuration until local cutover.
  define: {
    "process.env.NEXT_PUBLIC_AW_BACKEND": JSON.stringify("cloudflare"),
    // Do not let Vite inline values from .env.local into unported legacy
    // modules. Their imports are separately replaced by the fail-closed
    // guard below, so the Worker has neither a usable client nor endpoint
    // credentials for the old Supabase project.
    "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(""),
    "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": JSON.stringify(""),
    "process.env.SUPABASE_SERVICE_ROLE_KEY": JSON.stringify(""),
  },
  resolve: {
    alias: [
      // The old Next.js server retains its real Supabase modules. The Worker
      // build gets a fail-closed guard, so an unported call cannot silently
      // reach the previous production database.
      { find: /^@\/lib\/supabaseClient$/, replacement: cloudflareSupabaseGuard },
      { find: /^@\/lib\/supabaseAdmin$/, replacement: cloudflareSupabaseGuard },
    ],
  },
  plugins: [
    {
      // Legacy routes are still retained for the regular Next.js/Supabase
      // rollback server. Replacing them only in the Worker bundle prevents
      // old database URLs and client setup from being emitted there.
      name: "agewinners-cloudflare-legacy-api-route-guard",
      enforce: "pre",
      transform(_code, id) {
        return isLegacyApiRoute(id) ? { code: cloudflareLegacyApiRouteSource, map: null } : null;
      },
    },
    {
      name: "agewinners-cloudflare-no-supabase",
      enforce: "pre",
      resolveId(id) {
        if (
          id === "@/lib/supabaseClient" ||
          id === "@/lib/supabaseAdmin" ||
          id === "@supabase/supabase-js" ||
          id === "@supabase/ssr" ||
          /[\\/]lib[\\/]supabase(Client|Admin)$/.test(id)
        ) {
          return cloudflareSupabaseGuard;
        }
      },
    },
    vinext({
      cache: { cdn: cdnAdapter() },
    }),
    cloudflare({
      ...(process.env.AW_ONLINE_BUILD === "1" ? { configPath: "wrangler.online.jsonc" } : {}),
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
    {
      name: "agewinners-wrangler-gate",
      enforce: "post",
      generateBundle: {
        order: "post",
        handler(_, bundle) {
          const file = bundle["wrangler.json"];
          if (file?.type !== "asset") return;
          const config = JSON.parse(String(file.source));
          if (!config.main) return;
          config.build = { cwd: process.cwd(), command: "node scripts/cloudflare/deploy-check.mjs" };
          file.source = JSON.stringify(config);
        },
      },
    },
  ],
});
