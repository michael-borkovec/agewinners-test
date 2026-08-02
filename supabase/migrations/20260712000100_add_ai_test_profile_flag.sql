-- Identifies seeded AI/test profiles without relying on their display name in the application.
-- The flag is read by the network search and enables a read-only profile preview.

alter table public.user_profiles
  add column if not exists is_ai_test_user boolean not null default false;

comment on column public.user_profiles.is_ai_test_user is
  'True for internal AI/test profiles that can be opened in read-only test-profile preview mode.';

-- Backfill the existing seeded personas. New AI personas must explicitly set the flag on creation.
update public.user_profiles
set is_ai_test_user = true
where display_name ilike 'AI %'
  and is_ai_test_user is not true;
