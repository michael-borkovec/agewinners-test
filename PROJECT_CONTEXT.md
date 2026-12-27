\# AgeWinners — Project Context



\## Structure (high level)



\- src/

&#x20; - components/ → UI components

&#x20; - hooks/ → reusable logic

&#x20; - lib/

&#x20;   - supabase/ → client + DB interaction

&#x20;   - api/ → business logic wrappers

&#x20; - pages/ or app/ → routes



\- supabase/

&#x20; - migrations/

&#x20; - functions/



\---



\## Current System State



AW system:

\- defined (see AW logic doc)

\- canonical signed score and weighted profile metrics are implemented locally

\- migrations `20260622000200_align_aw_calculations_with_spec.sql` and `20260731000100_fix_aw_score_scale_and_profile_metrics.sql` were deployed directly to project `khcagyptelikhvfcvfdt` on 2026-08-02 and verified



Visibility system:

\- designed

\- requires DB + RLS enforcement



Auth:

\- Supabase-based

\- centralized in AuthShell; redundant per-page listeners and repeated session refresh cascades were removed in iteration 47



\---



\## Core Modules (expected)



\- Auth system

\- Feed system

\- Profile system

\- Post / Album / Image hierarchy

\- Comments system

\- Visibility engine

\- AW calculation engine

\- /my-tips history



\---



\## Recent Changes



\- Initial architecture defined

\- AW logic finalized (strict rules)

\- Visibility + reveal logic specified

\- Auth revalidation and notification polling stabilized; duplicate admin-alert requests removed

\- AW UI changed from the incorrect base-100 display to the signed specification scale

\- default local development switched to Turbopack; Webpack remains available as `npm run dev:webpack`



\---



\## Known Constraints



\- Real age must be snapshot (images.real\_age\_years)

\- Visibility is ALWAYS current (retroactive)

\- Comments depend on content visibility

\- Identity reveal depends on ALL images in post

\- Content reveal depends on user level

\- AI-generated test photos should usually use natural rectangular aspect ratios (portrait or landscape). Avoid square photos unless the square format is intentional; square photos must be displayed uncropped in AW.

\- Every AI test user should have at least one natural profile-suitable portrait: face-focused, framed from chest or waist upward, with the complete head visible and enough space for a circular avatar crop.



\---



\## Open Areas



\- DB schema finalization

\- RLS policies

\- Feed performance

\- Realtime updates

\- Deploy and verify the pending AW migration against Supabase project `khcagyptelikhvfcvfdt`

\- Continue reducing legacy ESLint debt; production build and targeted audit lint currently pass

## Cloudflare migration in progress (September 2026)

- Target: one Cloudflare account with separate local/experimental and later production resources.
- Worker runtime is prepared through vinext; the existing `npm run dev` remains unchanged.
- Remote D1 `agewinners-local` exists in WEUR but is intentionally empty until authentication and server-side authorization are ready.
- Existing R2 bucket `aw-local` is configured as the `PHOTOS` binding without changing stored objects.
- The future public environment must use its own Worker, D1 `agewinners-online`, R2 `aw-online`, domain, and secrets; it must never inherit writable local bindings.
- A local D1 schema draft and an AI-only export pipeline are available under `cloudflare/` and `scripts/cloudflare/`.
- The latest local export contains 14 AI accounts and passed an identity-isolation check over 7,487 rows.
- Supabase remains the active application backend and rollback source; no cutover has happened.
- Detailed gates and current status: `docs/CLOUDFLARE_MIGRATION.md`.
- Better Auth 1.7.2 and its matching `auth` schema CLI are installed and pinned. The isolated D1 endpoint lives under `/api/cloudflare-auth`; it has not replaced Supabase Auth or the existing login UI.
- The generated Better Auth schema is now the source embedded in the full D1 draft. A fresh local emulator accepted 118 schema commands and 62 AI-data batches; anonymous-session and synthetic sign-up/session smoke tests passed.
- Cloudflare auth is fail-closed: it requires an explicit enable switch, a 32+ character ignored/secret value, and a configured trusted base URL. The local experiment skips email verification; the future online environment defaults to requiring it.
- Public Cloudflare sign-up is disabled by default. Session creation requires a matching active `user_profiles` row, and protected D1 routes derive the user ID only from the server-validated cookie.
- `/api/cloudflare/profile/me` is the first protected D1 application endpoint. Local tests passed for active access (`200`), denied public sign-up with no inserted row (`400`), suspended sign-in (`401`) and an already-issued suspended session (`403`).
- `/api/cloudflare/guesses` is the first protected D1 write endpoint. It enforces the official 16–116 age range, immutable pre-guess Bayesian weight, duplicate protection, active-account checks and current image/post/album visibility on the server.
- D1 migration `0002_aw_guess_invariants.sql` recomputes profile and image aggregates transactionally. The AI export resets mutable aggregates before import so 1,771 source guesses rebuild them exactly once; a fresh local import reported zero profile and image aggregate mismatches.
- Protected `/api/cloudflare/feed` now implements bounded category/hidden filters, unseen-image selection, blocks, current strict visibility, feed scoring and an author cap. Its local Worker runtime test passed; it is not connected to the UI and still needs later end-to-end parity coverage before cutover.

## Úrovně komunity a AgeWinner

Pravidla změněná oproti původnímu ODT jsou uvedena v [aktuální logice](docs/AGE_LEVELS.md). Od migrace 0012 platí 120 dní členství bez Bank iD. Viz [provozní popis](docs/AGE_LEVELS_OPERATIONS.md). [Sociální sítě](docs/SOCIAL_NETWORKS.md) zahrnují etapy 1 až 5 s migrací 0013. Připojení účtu poskytovatele ani externí tipování nejsou součástí tohoto vydání.
