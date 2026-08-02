/**
 * File purpose
 * - Repair remote databases whose migration history contains the AI-profile flag migration
 *   but whose public.user_profiles table does not contain the column.
 * Main responsibilities
 * - Add the flag idempotently and restore the documented AI test-profile labels.
 * Related modules
 * - app/users/[userId]/page.tsx
 * - docs/DATABASE.md
 */

begin;

alter table public.user_profiles
  add column if not exists is_ai_test_user boolean not null default false;

comment on column public.user_profiles.is_ai_test_user is
  'Marks synthetic/test profiles that should be visibly labelled in the application.';

update public.user_profiles
set is_ai_test_user = true
where lower(coalesce(display_name, '')) like 'ai %';

commit;
