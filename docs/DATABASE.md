# IMPORTANT
This document is the source of truth for DB structure.
Do not assume anything outside this file.

## AW trajectory read path (October 2026)

Photo-gap guidance adds no schema changes: `stats?action=photo-gaps` aggregates
the authenticated active owner's `images.real_age_years` into completed age years,
using valid nonfuture `taken_at` and `guesses_count` only to distinguish unrated
photos. Moderated/suspended images are excluded; private and experimental photos
are included to avoid calling existing photos missing. No guesses are revealed.
The same summary is included in the sidebar's `hot-messages` response.

No schema or stored-data changes. The authenticated Cloudflare stats endpoint keeps
`aw_user_stats_history` for the unfiltered 50-day daily history. Longer intervals
are reconstructed from the owner's `images.taken_at`, `images.aw_age_image`, and
`SUM(age_guesses.weight_at_guess)` per image. The five-year window is evaluated
at each historical point; absent weight returns null, never AW zero.
Owner identity is derived from the server session; inactive owners, moderated or
suspended images, future photos and noneligible ages are excluded. Tag filters use
`image_tags` with `photo_category` fallback. Experimental photos require explicit inclusion.

The authenticated `stats?action=trajectory-photos` read returns the historical
point's eligible owner photo IDs, capture dates, and counts of stored guess
weights. It uses the same date window, eligibility, and filters as the historical
trajectory. Daily snapshots do not store contributing photo IDs.

\# AgeWinners – Database Structure (AW)



This document describes the \*\*current known structure of the AgeWinners database\*\* used by the web application.  

The description is \*\*not guaranteed to be complete\*\* and will be \*\*updated iteratively as the project evolves\*\*.



The goal of this document is to provide \*\*AI assistants and developers with context\*\* about how the database is structured.



---



\# Overview



The AgeWinners database is built on \*\*Supabase (PostgreSQL)\*\*.



Core concepts:



\- Users create \*\*posts\*\*

\- Posts contain \*\*images\*\*

\- Images may belong to \*\*albums\*\*

\- Other users \*\*guess the age\*\* of a person in an image

\- Some data is revealed \*\*after time delays\*\*

\- Identity may remain \*\*anonymous for a period\*\*



\### AI test profiles

`public.user_profiles.is_ai_test_user` is a non-null boolean flag (default `false`) for internal AI/test accounts.

It enables the read-only test-profile preview from Network search. Existing AI personas are backfilled by
`20260712000100_add_ai_test_profile_flag.sql`; future AI personas must set it to `true` when created.



---



\# Tables

\## user_login_events

Stores authenticated login history with one row per Supabase auth session.

Important fields:

| column | type | description |
|------|------|-------------|
| user_id | uuid | authenticated user |
| session_id | text | stable Supabase JWT session identifier; unique per user |
| source | text | `auth_session` or reconstructed `historical_activity` |
| logged_in_at | timestamptz | login/session start timestamp |

Rules:

- `record_my_login_event()` takes identity and `session_id` only from the authenticated JWT
- reloads, token refreshes and multiple tabs cannot duplicate the same login session
- users can read only their own rows through RLS
- historical action days are backfilled as the minimum provable login history
- historical login-only days without an action cannot be reconstructed
- `aw_user_activity_50_days()` exposes a daily `login` flag from this table
- `get_my_login_history_stats(view)` returns owner-only login/activity aggregates:
  - `50d` = daily rows with exact `HH:mm` login times
  - `1y` = ISO-week rows with login counts
  - `life` = yearly rows with login counts
- all login-history buckets use the `Europe/Prague` timezone
- every row also contains photos, tips, posts, non-deleted comments, given image likes and received image likes in the same bucket
- comment-like columns remain present and return `0` on environments where `comment_likes` is not installed

---

\## notifications

Stores in-app notifications for a specific recipient user.

Primary key:

- `id` (bigint)

Important fields:

| column | type | description |
|------|------|-------------|
| user_id | uuid | recipient user |
| actor_user_id | uuid | user who caused the event |
| type | text | notification type |
| entity_id | uuid | related entity, currently `connection_requests.id` |
| is_read | boolean | unread/read state |
| read_at | timestamptz | time when notification was read |
| created_at | timestamptz | creation time |

Current supported types:

- `connection_request_received`
- `connection_request_accepted`
- `connection_request_declined`

---

\## post_stories

Stores an optional author story attached to a post. A post can have at most one story.

Primary key:

- `id` (bigint)

Important fields:

| column | type | description |
|------|------|-------------|
| post_id | bigint | parent post |
| author_user_id | uuid | story author, normally the post author |
| body | text | optional story text, max 3000 chars |
| hidden_by_moderation | boolean | moderation hide flag |
| hidden_by_suspension | boolean | suspension hide flag |
| created_at | timestamptz | creation time |
| updated_at | timestamptz | last update time |

Related tables:

- `post_story_images` stores story-only images, separate from tipované `images`
- `post_story_likes` stores reactions to stories
- `post_story_reports` stores story reports
- `comments.target_type` supports `story` with `comments.story_id`

Visibility:

- follows parent post effective visibility
- if post is in an album, album visibility overrides post visibility
- owner and privileged viewers can access
- My Tips loader returns story only after content reveal, unless viewer is privileged

---

\## comments

Stores threaded comments attached to posts, images, or post stories.

Primary key:

- `id` (bigint)

Important fields:

| column | type | description |
|------|------|-------------|
| author_user_id | uuid | user who wrote the comment |
| post_id | bigint | related post; present for post, image, and story comments |
| image_id | bigint | related image for image comments |
| story_id | bigint | related post story for story comments |
| parent_comment_id | bigint | optional parent comment for replies |
| target_type | text | `post`, `image`, or `story` |
| body | text | comment body |
| is_deleted | boolean | soft-delete flag |
| is_hidden_by_moderation | boolean | moderation hide flag |
| hidden_by_suspension | boolean | suspension hide flag |
| author_snapshot_display_name | text | display name snapshot |
| author_snapshot_avatar_url | text | avatar snapshot |
| created_at | timestamptz | creation time |
| updated_at | timestamptz | last update time |

Security:

- RLS enabled by migration `20260630000100_comments_rls.sql`
- authenticated users can select only non-deleted, non-hidden comments for content they can view
- comment visibility follows the target content:
  - post comment -> post visibility, with album visibility override when the post is in an album
  - image comment -> image visibility plus effective post/album visibility
  - story comment -> parent story visibility plus effective post/album visibility
- privileged viewers (`super_user`, `moderator`, `admin`) bypass visibility checks
- authenticated users can insert comments only as themselves and only for visible targets
- replies must reference a visible, non-deleted parent comment on the same target
- direct client updates/deletes are intentionally not allowed by RLS; comment deletion uses a server API route with service role after explicit permission checks

---

\## aw\_user\_stats\_history

Stores daily snapshots of selected profile statistics for historical charts.

Primary key:

- `user_id` + `snapshot_date`

Important fields:

| column | type | description |
|------|------|-------------|
| user_id | uuid | owner of the snapshot |
| snapshot_date | date | one snapshot per user and day |
| aw_age | numeric | current AW age snapshot |
| aw_score_norm_pct | numeric | current AW score snapshot in normalized percent form |
| avg_accuracy_pct | numeric | current average guess accuracy snapshot |
| power_score | numeric | current power score snapshot |
| created_at | timestamptz | insert time |
| updated_at | timestamptz | last overwrite time for same day |

Usage:

- profile statistics history charts
- month/year trend views for AW age, AW score, average accuracy

Security:

- RLS enabled
- user can read/write only own rows

AW calculation rules (aligned by migration `20260622000200_align_aw_calculations_with_spec.sql`):

- `aw_max_err_for_age(real_age) = max(real_age - 16, 116 - real_age)`
- `aw_guess_accuracy(guess, real) = clamp(100 * (1 - abs(guess - real) / maxErr), 0, 100)`
- a new guess stores a Bayesian weight snapshot calculated before that guess:
  `(5 * 60 + aw_accuracy_sum) / (5 + aw_guesses_count) / 100`
- `age_guesses.weight_at_guess` is immutable after insert
- image AW age uses the weighted mean of normalized signed deviations with `weight_at_guess`
- profile AW age and AW score weight each eligible image by the sum of its stored guess weights
- current profile AW aggregation includes only `include_in_global_aw = true` images taken in the last 5 years
- mutable profile/image aggregates are recomputed from source rows; historical stored guess weights are never rewritten
- `get_my_aw_metrics_v2`, `get_my_power_score_v2` and the gamified feed use the canonical normalized accuracy

---

\## wellbeing\_daily\_entries

Stores voluntary daily wellbeing check-ins for the `/stats?section=wellbeing` section.

Primary key:

- `user_id` + `entry_date`

Important fields:

| column | type | description |
|------|------|-------------|
| user_id | uuid | owner of the entry |
| entry_date | date | one entry per user and day |
| mood | text | selected mood: `lehka`, `klid`, `radost`, `unava`, `napeti` |
| mood_score | smallint | numeric mood value for charts, 1-10 |
| energy_score | smallint | subjective energy value, 1-10 |
| sleep_hours | numeric | sleep hours, 0-24 |
| movement_minutes | integer | movement in minutes, 0-1440 |
| water_glasses | smallint | water glasses, 0-30 |
| water_liters | numeric | water in liters, 0.5 steps from 0.5 to 5 |
| food_amount | text | optional food amount: `malo`, `bezne`, `moc`, `bez_jidla` |
| food_type | text | optional food type: `dietni`, `vegan`, `vegetarian`, `vyvazena`, `bezna`, `sladke`, `maso`, `nezdrava` |
| entry_visibility | text | visibility for the whole daily entry: `everyone`, `contacts`, or `private`; defaults to `everyone` |
| self_care_done | boolean | optional self-care flag |
| note | text | optional private note, max 1000 chars |
| created_at | timestamptz | insert time |
| updated_at | timestamptz | last update time |

Usage:

- daily wellbeing save button
- mood, energy, sleep, movement, water, food charts and editable monthly history in the wellbeing stats section

Security:

- RLS enabled
- user can select/insert/update/delete only own rows

---

\## wellbeing\_plan\_entries

Stores long-term plans and habits for sleep, movement, water, and food.

Primary key:

- `user_id` + `plan_date`

Important fields:

| column | type | description |
|------|------|-------------|
| user_id | uuid | owner of the plan row |
| plan_date | date | one plan row per user and day |
| sleep_hours | numeric | planned sleep hours |
| movement_minutes | integer | planned movement in minutes |
| water_liters | numeric | planned water in liters |
| food_amount | text | planned food amount |
| food_type | text | planned food type |
| created_at | timestamptz | insert time |
| updated_at | timestamptz | last update time |

Security:

- RLS enabled
- user can select/insert/update/delete only own rows

---

\## profile\_visits

Stores visits of public profile cards, used by `/stats?section=traffic`.

Primary key:

- `id` (bigint)

Important fields:

| column | type | description |
|------|------|-------------|
| id | bigint | visit id |
| viewed_user_id | uuid | profile owner whose profile was viewed |
| viewer_user_id | uuid | authenticated user who viewed the profile |
| viewed_at | timestamptz | visit timestamp |

Usage:

- profile page `/users/[userId]` records a visit when another authenticated user opens the profile
- traffic stats show visits over the last 30 days and recent visitors
- own profile views are not recorded

Security:

- RLS enabled
- authenticated users can insert only their own visits as `viewer_user_id`
- users can select only visits where they are `viewed_user_id`

---

\## referral\_codes

Stores each user's short public AW invite slug.

Primary key:

- `user_id`

Important fields:

| column | type | description |
|------|------|-------------|
| user_id | uuid | owner of the invite code |
| slug | text | short public code used in `/ref/{slug}`, unique, 6-8 lowercase letters |
| created_at | timestamptz | creation time |

Security:

- RLS enabled
- authenticated users can read only their own slug
- public links do not expose email, auth id, or display name

---

\## referrals

Stores AW invite usage and Power score bonus windows.

Primary key:

- `id` (uuid)

Important fields:

| column | type | description |
|------|------|-------------|
| referrer_user_id | uuid | user who owns the invite link |
| referred_user_id | uuid | user who registered through the invite link |
| referral_slug | text | slug used at registration time |
| registered_at | timestamptz | referred user's registration time |
| activated_at | timestamptz | set when referred user has at least 1 image and 10 age guesses |
| bonus_expires_at | timestamptz | 30 days after activation |

Rules:

- one referred user can have only one referrer
- self-referral is blocked
- bonus = 10% of referred user's latest Power score
- only active, non-expired referrals count
- maximum 10 active referrals with highest referred Power score count into the bonus
- referred user's own Power score is not reduced

Security:

- RLS enabled
- users can select rows where they are referrer or referred user
- writes are handled by backend functions/triggers

---

\## aw\_challenges

Stores user-created AW challenges. A challenge stores the AW score snapshot from the start of the challenge and the target AW score for later comparison. It does not define or change AW score calculation rules.

Primary key:

- `id` (uuid)

Important fields:

| column | type | description |
|------|------|-------------|
| owner_user_id | uuid | challenge owner |
| title | text | challenge title |
| public_message | text | optional text for public presentation |
| private_goal | text | optional personal goal |
| private_goal_visibility | text | `private` by default, can later become `everyone` |
| visibility | text | `private`, `contacts`, or `everyone` |
| status | text | `draft`, `active`, `completed`, `missed`, `extended`, `cancelled`, `archived` |
| start_date | date | challenge start date |
| target_date_original | date | original deadline; immutable after activation |
| target_date_current | date | current deadline; may be extended |
| baseline_aw_score_norm_pct | numeric | AW score snapshot at challenge start, in existing normalized AW score scale |
| target_aw_score_norm_pct | numeric | target AW score in existing normalized AW score scale |
| photo_scope | text | `auto_period` or `challenge_tag` |
| challenge_tag | text | tag used when `photo_scope = challenge_tag` |
| include_experimental_images | boolean | for `auto_period` challenges, whether experimental photos are included |
| activated_at | timestamptz | activation time |
| completed_at | timestamptz | completion time |
| extended_at | timestamptz | extension time |
| private_goal_published_at | timestamptz | time when private goal was made public |

Security:

- RLS enabled
- users can select/insert/update only own challenges
- authenticated users can select public challenges where `visibility = everyone`
- accepted contacts can select challenges where `visibility = contacts`
- users can delete only own draft challenges
- after activation, baseline AW score, target AW score, original deadline, photo scope, start date, and public message are immutable
- active challenges allow limited editing of title, current deadline extension, visibility, private goal, and private goal visibility
- challenge tag can be created once when missing; after it exists, it is immutable
- challenge tag is unique per owner user; different users may use the same tag text
- active challenge can switch from `auto_period` to `challenge_tag` only when the tag is created in the same update
- `auto_period` challenges use image `taken_at` date for membership, not post publication date
- `include_experimental_images` applies only to `auto_period` challenges

---

\## aw\_challenge\_images

Stores durable image membership in a challenge. This table is used to lock in photos that have already been included, so a later image metadata change cannot remove them from the historical challenge set.

Primary key:

- `challenge_id` + `image_id`

Important fields:

| column | type | description |
|------|------|-------------|
| challenge_id | uuid | related AW challenge |
| image_id | bigint | related image |
| source | text | `auto_period`, `challenge_tag`, or `reference` |
| locked_in_at | timestamptz | time when the image was locked into the challenge |
| was_experimental_at_lock | boolean | whether the image was experimental when it was locked |

Security:

- RLS enabled
- challenge owner can insert membership rows
- challenge owner can read rows
- authenticated users can read membership rows of public challenges
- accepted contacts can read membership rows of contact-visible challenges

Usage:

- `challenge_tag` challenges are driven by the challenge tag on photos/posts
- when applying a challenge tag to a post, the intended behavior is to assign it to all photos in that post
- `auto_period` challenges include photos by `taken_at` date within the challenge interval
- once a photo is locked into a challenge, later marking it as experimental must not remove it from the challenge

---

\## app\_runtime\_settings

Stores small globally applied runtime configuration values managed from admin UI.

Primary key:

- `setting_key`

Important fields:

| column | type | description |
|------|------|-------------|
| setting_key | text | unique setting identifier |
| int_value | integer | numeric setting value |
| text_value | text | optional text setting value |
| updated_at | timestamptz | last change time |
| updated_by | uuid | admin user who last changed the value |

Current usage:

- `post_reveal_delay_days` = global number of days needed for post de-anonymization in `Moje tipy`

Security:

- RLS enabled
- public read is allowed only for safe runtime values
- writes are done via admin server API



\## user\_profiles



Stores profile information for each registered user.



Primary key:

\- `user\_id` (UUID) — references Supabase Auth user



Important fields:



| column | type | description |

|------|------|-------------|

| user\_id | uuid | user id from Supabase auth |

| registration\_number | bigint | permanent signup order number, unique and increasing from 1 |

| display\_name | text | public name shown in UI |

| avatar\_url | text | profile avatar |

| bio | text | user biography |

| super\_user | boolean | admin/special user flag |

| personalization\_ads\_consent | boolean | whether the user granted consent for personalization and ad targeting |

| personalization\_ads\_consent\_at | timestamptz | timestamp when the consent was granted |

| website\_url | text | optional profile contact link |

| website\_url\_hidden | boolean | hides website from profile contact preview |

| public\_email | text | optional public contact email for collaborations |

| public\_email\_hidden | boolean | hides public email; defaults to hidden |

| instagram\_url | text | optional Instagram profile link |

| instagram\_url\_hidden | boolean | hides Instagram link |

| facebook\_url | text | optional Facebook profile/page link |

| facebook\_url\_hidden | boolean | hides Facebook link |

| tiktok\_url | text | optional TikTok profile link |

| tiktok\_url\_hidden | boolean | hides TikTok link |

| youtube\_url | text | optional YouTube channel link |

| youtube\_url\_hidden | boolean | hides YouTube link |

| linkedin\_url | text | optional LinkedIn profile link |

| linkedin\_url\_hidden | boolean | hides LinkedIn link |

| x\_url | text | optional X profile link |

| x\_url\_hidden | boolean | hides X link |

| contact\_note | text | optional contact/collaboration note |

| contact\_note\_hidden | boolean | hides contact note |



Used by:



\- sidebar profile

\- post author display

\- identity reveal logic

\- optional display / sorting by exact signup order



Notes:



\- exact signup order is assigned from `auth.users` creation order

\- `public.user_profiles.registration_number` mirrors the source-of-truth record from `public.user_registration_orders`



---



\## user\_registration\_orders



Stores the exact permanent registration order for each account.



Primary key:



\- `user\_id` (uuid) — references `auth.users.id`



Important fields:



| column | type | description |

|------|------|-------------|

| user\_id | uuid | auth user id |

| registration\_number | bigint | unique order number starting at 1 |

| auth\_created\_at | timestamptz | `auth.users.created_at` snapshot used for historical backfill/reference |

| assigned\_at | timestamptz | time when the order number row was created |



Usage:



\- exact ordering of registrations

\- backfill and future synchronization into `public.user_profiles.registration_number`



Security:



\- RLS enabled

\- authenticated user can read only own row



---



\# posts



Represents a \*\*post created by a user\*\*.



A post may contain:



\- single photo

\- multiple photos

\- photos grouped into albums



Important fields:



| column | type | description |

|------|------|-------------|

| id | bigint | primary key |

| user\_id | uuid | author |

| title | text | post title |

| text | text | post description |

| created\_at | timestamp | creation time |



Relations:



Album model notes:

\- `albums` are collections of posts

\- `post_albums` is the active and only source of truth for assigning a post to an album

\- images belong to posts via `post_images`, not directly to albums

\- `posts.album_id` is legacy and should not be used by active logic

\- empty album is a valid state

\- empty post is not a valid state and should be removed

---

\## image\_aw\_directions

Stores optional AW direction metadata for photos. A photo can have zero, one, or more AW directions.

Primary key:

\- `image_id` + `direction_key`

Important fields:

| column | type | description |
|------|------|-------------|
| image_id | bigint | related `images.id` |
| direction_key | text | stable direction key, currently one of `sport_movement`, `cosmetics_style`, `nutrition_lifestyle`, `supplements_superfoods`, `recovery_energy`, `aesthetic_care` |
| created_at | timestamptz | creation time |

Usage:

\- upload/edit photo UI
\- suggested direction-specific tags
\- future filtering, statistics, and AW direction comparisons

Security:

\- RLS enabled
\- authenticated users can read direction rows for existing images
\- image owner can insert/delete directions for own images
\- privacy and feed visibility still depend on the underlying post/image visibility rules

---

\## RPC: get\_gamified\_feed\_image\_batch

Returns one feed batch for the authenticated viewer.

Purpose:

\- selects eligible feed photos for guessing

\- excludes the viewer's own photos

\- excludes photos the viewer already guessed

\- excludes moderation/admin/suspension-hidden content

\- respects backend visibility rules for `images.visibility` plus effective post/album visibility

\- uses `post_albums` for active album context and does not use legacy `posts.album_id`

\- computes `feed_score` from contribution, Power score, under-tipped, recency, and diversity signals

\- returns up to 10 images as 7 preferred + 3 random candidates, with max 2 photos from the same author

---

\## AW score scale and profile metrics (2026-07-31)

Canonical AW score follows `zakladni logika-5-prehledne.odt`:

\- `max_error = max(real_age - 16, 116 - real_age)`

\- `aw_score_norm = (guessed_age - real_age) / max_error`

\- `aw_score_norm_pct = aw_score_norm * 100`

\- the displayed and stored percentage is signed, normally from `-100` to `+100`; no `+100` display baseline is used

\- aggregates must use the immutable `age_guesses.weight_at_guess`

Migration `20260731000100_fix_aw_score_scale_and_profile_metrics.sql`:

\- converts already stored history and challenge targets from the former base-100 display scale to the signed scale

\- recreates current-user AW metric RPCs on the signed scale

\- adds `get_profile_aw_metrics_v2(p_user_id)` with weighted photo aggregation

\- enforces profile-age visibility, photo visibility, contacts, privileged-viewer rules, and moderation-hidden flags in the backend

Deployment status:

\- migrations `20260622000200_align_aw_calculations_with_spec.sql` and `20260731000100_fix_aw_score_scale_and_profile_metrics.sql` were applied to project `khcagyptelikhvfcvfdt` on 2026-08-02

\- deployment was verified by existence of all four v2/canonical RPCs, signed history range, converted challenge targets, and enabled protection triggers

\- all 46 local migration versions were normalized to unique 14-digit timestamps and reconciled with `supabase_migrations.schema_migrations`; `Local` and `Remote` are aligned
\- all 47 deployed migration versions were normalized to unique 14-digit timestamps and reconciled with `supabase_migrations.schema_migrations`; `Local` and `Remote` were aligned before the next local pagination migration

\- pre-migration backup: `backups/before-aw-migration-20260802.dump` with readable schema export `backups/before-aw-migration-20260802-schema.sql`

---

\## RPC: get\_my\_tipped\_post\_ids\_page

Returns a post-level page for the authenticated user's `Moje tipy` history.

Purpose:

\- avoids downloading a fixed block of up to 200 guesses on every page load

\- includes only posts whose currently active photos were all guessed by `auth.uid()`

\- orders completed posts by the user's latest guess in the post

\- returns only post IDs and timestamps; content visibility remains enforced by RLS and `loadMyTipPosts`

---

## Cloudflare D1

D1 is the application database for the Cloudflare Worker. The PostgreSQL sections above document the original schema.

The original Cloudflare D1 migration `cloudflare/d1/migrations/0001_aw_schema.generated.sql` contains the Better Auth 1.7.2 schema. `cloudflare/d1/auth-schema.generated.sql` is the current CLI snapshot from `cloudflare/auth.config.mjs`. The schema conversion script writes a separate draft.

Dedicated D1 authentication tables:

- `auth_users`: Better Auth identity plus `legacy_supabase_id` and `must_reset_password` migration fields.
- `auth_sessions`: secure session token, expiry, client metadata and user relation.
- `auth_accounts`: credential/provider data with a unique `(provider_id, account_id)` identity after migration 0006.
- `auth_verifications`: hashed verification identifiers and expiring values.
- `auth_rate_limits`: database-backed distributed authentication rate limits.

Cloudflare authorization currently requires a server-validated Better Auth session and a matching `user_profiles.account_status = 'active'` row. Public account creation is disabled by default. The first protected application query, `/api/cloudflare/profile/me`, binds the session user ID as a SQL parameter and never accepts an identity supplied by the browser.

D1 guess writes are implemented by `/api/cloudflare/guesses` and `lib/cloudflare/guess-repository.ts`. The server derives the guesser from the verified session, clamps the submitted age to 16–116, calculates the Bayesian `weight_at_guess` from the profile state before insertion, rejects non-privileged duplicate guesses and checks blocks, account/moderation state and current image, post and album visibility. Unlike the current PostgreSQL feed helper mismatch, the D1 rule follows the official specification: every applicable visibility layer must permit access, so the most restrictive image/post/album setting wins.

Migration `0002_aw_guess_invariants.sql` protects stored identity, age, timestamp and weight snapshots from later changes and updates `user_profiles` and `images` aggregates inside the same database statement. AI export files deliberately set mutable guess aggregates to zero or null before importing `age_guesses`; D1 triggers rebuild them from source rows. The clean local import verification must report zero `profile_guess_aggregate_mismatches` and zero `image_guess_aggregate_mismatches` before any remote import.

Migration `0005_introductory_guess_mode.sql` adds two private account preferences to `user_profiles`. `introductory_guess_mode` defaults to enabled and `introductory_guess_answered` records the latest answered milestone. The profile's existing `aw_guesses_count` supplies the current multiple of 30. Existing accounts start with their current milestone marked as answered. The dedicated profile endpoint reads and updates only the authenticated active account.

Migration `0006_better_auth_account_identity.sql` removes the obsolete `issuer` column and preserves the account rows. Check for duplicate `(provider_id, account_id)` pairs, record a D1 Time Travel bookmark, and pause authentication and related writes for the coordinated migration and Worker deployment. Apply the migration before starting the upgraded Worker. The previous Worker requires its previous D1 schema. After deploying, request new magic links and restart pending OAuth sign-ins.

Local/experimental and online/public deployments must never share writable data. They use separate Workers, D1 databases, R2 buckets and authentication secrets under one Cloudflare account.

## Úrovně komunity a AgeWinner

Nová pravidla v D1 od migrací 0009 až 0011 mají přednost před staršími popisy pro Supabase. Viz [výpočty](AGE_LEVELS.md) a [tabulky, pohledy a migrace](AGE_LEVELS_OPERATIONS.md).

Migrace 0012 mění výchozí nastavení aw_rules.min_account_days na 120. Aplikace uděluje titul podle aw_chances.route bez podmínky aw_verification. Datové struktury ověření zůstávají zachované.

Migrace 0013 doplňuje samostatné publikum odkazů do user_profile_contacts.social_audiences, zdroj registrace do referrals.invite_source a souhrn otevření do referral_opens. Přístupová pravidla a význam měření popisují [sociální sítě](SOCIAL_NETWORKS.md).

## D1 a rozhraní AW – prosinec 2026

Migrace 0014_d1_read_indexes.sql doplňuje pouze indexy. Lhůty, pravidla viditelnosti a verze výsledků se nemění. Kontrola schématu Better Auth běží před vydáním na lokálních migracích. Viz D1_PERFORMANCE.md.

## Automatické přepočty AW – prosinec 2026

Migrace 0015_aw_sync_clock.sql přidává pomocnou tabulku s nejvýše jedním řádkem a triggery nad vstupy výpočtů. Prázdná tabulka vynutí kompletní výpočet. Při změně kanonických pohledů aktualizovat seznam vstupů a termínů v migraci a levels.ts a vymazat pomocný řádek.
