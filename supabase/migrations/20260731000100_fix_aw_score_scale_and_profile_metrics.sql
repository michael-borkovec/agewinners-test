/*
 * File purpose
 * - Align stored and returned AW score values with the signed -100..+100 scale.
 * Main responsibilities
 * - Remove the legacy +100 display baseline from current and historical AW metrics.
 * - Preserve weighted profile aggregation from immutable guess-weight snapshots.
 * - Expose viewer-scoped profile metrics with backend visibility enforcement.
 * Related APIs, components, or modules
 * - lib/api/stats.ts
 * - app/users/[userId]/page.tsx
 * - app/profile/as-seen/page.tsx
 */

begin;

-- Values written before this migration used 100 as the zero point.
-- Preserve historical timestamps during this one-time representation change.
alter table public.aw_user_stats_history
  disable trigger aw_user_stats_history_set_updated_at;

update public.aw_user_stats_history
set aw_score_norm_pct = aw_score_norm_pct - 100::numeric
where aw_score_norm_pct is not null;

alter table public.aw_user_stats_history
  enable trigger aw_user_stats_history_set_updated_at;

-- Active challenges are intentionally immutable to application users. Disable
-- only their named guard while converting the stored score scale, then restore
-- it inside the same transaction. A failure rolls back the trigger state too.
alter table public.aw_challenges
  disable trigger aw_challenges_set_updated_at;

update public.aw_challenges
set
  baseline_aw_score_norm_pct = case
    when baseline_aw_score_norm_pct is null then null
    else baseline_aw_score_norm_pct - 100::numeric
  end,
  target_aw_score_norm_pct = target_aw_score_norm_pct - 100::numeric;

alter table public.aw_challenges
  enable trigger aw_challenges_set_updated_at;

create or replace function public.aw_snapshot_user_stats(
  p_user_id uuid,
  p_snapshot_date date default current_date
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aw_age numeric;
  v_aw_score_norm_pct numeric;
  v_avg_accuracy_pct numeric;
begin
  with eligible_images as (
    select
      i.id,
      i.real_age_years,
      i.aw_age_image,
      coalesce(sum(g.weight_at_guess), 0)::numeric as image_weight
    from public.images i
    join public.age_guesses g on g.image_id = i.id
    where i.uploader_user_id = p_user_id
      and coalesce(i.include_in_global_aw, true) = true
      and i.taken_at >= p_snapshot_date - interval '5 years'
      and i.taken_at < p_snapshot_date + interval '1 day'
      and i.real_age_years between 16 and 116
      and i.aw_age_image is not null
    group by i.id, i.real_age_years, i.aw_age_image
  )
  select
    sum(e.aw_age_image * e.image_weight) / nullif(sum(e.image_weight), 0),
    100::numeric * (
      sum(
        ((e.aw_age_image - e.real_age_years) / public.aw_max_err_for_age(e.real_age_years))
        * e.image_weight
      ) / nullif(sum(e.image_weight), 0)
    )
  into v_aw_age, v_aw_score_norm_pct
  from eligible_images e
  where e.image_weight > 0;

  select avg(public.aw_guess_accuracy(g.guessed_age, i.real_age_years))
  into v_avg_accuracy_pct
  from public.age_guesses g
  join public.images i on i.id = g.image_id
  where g.guesser_user_id = p_user_id
    and i.real_age_years between 16 and 116;

  insert into public.aw_user_stats_history (
    user_id,
    snapshot_date,
    aw_age,
    aw_score_norm_pct,
    avg_accuracy_pct,
    power_score
  )
  values (
    p_user_id,
    p_snapshot_date,
    v_aw_age,
    v_aw_score_norm_pct,
    v_avg_accuracy_pct,
    null
  )
  on conflict (user_id, snapshot_date)
  do update set
    aw_age = excluded.aw_age,
    aw_score_norm_pct = excluded.aw_score_norm_pct,
    avg_accuracy_pct = excluded.avg_accuracy_pct,
    power_score = coalesce(public.aw_user_stats_history.power_score, excluded.power_score);
end;
$$;

create or replace function public.get_my_aw_metrics_v2()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with eligible_images as (
    select
      i.id,
      i.real_age_years,
      i.aw_age_image,
      coalesce(sum(g.weight_at_guess), 0)::numeric as image_weight
    from public.images i
    join public.age_guesses g on g.image_id = i.id
    where i.uploader_user_id = auth.uid()
      and coalesce(i.include_in_global_aw, true) = true
      and i.taken_at >= current_date - interval '5 years'
      and i.taken_at < current_date + interval '1 day'
      and i.real_age_years between 16 and 116
      and i.aw_age_image is not null
    group by i.id, i.real_age_years, i.aw_age_image
  ),
  aw_metrics as (
    select
      sum(e.aw_age_image * e.image_weight) / nullif(sum(e.image_weight), 0) as aw_age,
      100::numeric * (
        sum(
          ((e.aw_age_image - e.real_age_years) / public.aw_max_err_for_age(e.real_age_years))
          * e.image_weight
        ) / nullif(sum(e.image_weight), 0)
      ) as aw_score
    from eligible_images e
    where e.image_weight > 0
  ),
  accuracy_metric as (
    select avg(public.aw_guess_accuracy(g.guessed_age, i.real_age_years)) as accuracy
    from public.age_guesses g
    join public.images i on i.id = g.image_id
    where g.guesser_user_id = auth.uid()
      and i.real_age_years between 16 and 116
  )
  select jsonb_build_object(
    'awAgeUser', aw.aw_age,
    'awScoreNormPct', aw.aw_score,
    'avgAccuracyPct', acc.accuracy,
    'awScoreScale', 'signed_v2'
  )
  from aw_metrics aw
  cross join accuracy_metric acc;
$$;

revoke all on function public.get_my_aw_metrics_v2() from public;
grant execute on function public.get_my_aw_metrics_v2() to authenticated;

create or replace function public.get_profile_aw_metrics_v2(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with viewer as (
    select
      auth.uid() as user_id,
      public.is_privileged_viewer(auth.uid()) as is_privileged
  ),
  profile_access as (
    select
      target.user_id,
      v.user_id as viewer_id,
      v.is_privileged,
      coalesce(target.allow_age_visible, true) as allow_age_visible,
      coalesce(target.profile_age_visibility, 'contacts') as age_visibility,
      public.are_accepted_contacts(v.user_id, target.user_id) as is_contact
    from public.user_profiles target
    cross join viewer v
    where target.user_id = p_user_id
      and v.user_id is not null
  ),
  eligible_images as (
    select
      i.id,
      i.real_age_years,
      i.aw_age_image,
      coalesce(sum(g.weight_at_guess), 0)::numeric as image_weight
    from profile_access pa
    join public.images i on i.uploader_user_id = pa.user_id
    join public.age_guesses g on g.image_id = i.id
    where pa.allow_age_visible = true
      and (
        pa.is_privileged
        or pa.viewer_id = pa.user_id
        or pa.age_visibility = 'everyone'
        or (pa.age_visibility = 'contacts' and pa.is_contact)
      )
      and (
        pa.is_privileged
        or pa.viewer_id = pa.user_id
        or coalesce(i.visibility, 'everyone') = 'everyone'
        or (coalesce(i.visibility, 'everyone') = 'contacts' and pa.is_contact)
      )
      and (pa.is_privileged or pa.viewer_id = pa.user_id or (
        coalesce(i.hidden_by_suspension, false) = false
        and coalesce(i.hidden_by_admin, false) = false
      ))
      and coalesce(i.include_in_global_aw, true) = true
      and i.taken_at >= current_date - interval '5 years'
      and i.taken_at < current_date + interval '1 day'
      and i.real_age_years between 16 and 116
      and i.aw_age_image is not null
    group by i.id, i.real_age_years, i.aw_age_image
  )
  select jsonb_build_object(
    'awAgeUser', sum(e.aw_age_image * e.image_weight) / nullif(sum(e.image_weight), 0),
    'awScoreNormPct', 100::numeric * (
      sum(
        ((e.aw_age_image - e.real_age_years) / public.aw_max_err_for_age(e.real_age_years))
        * e.image_weight
      ) / nullif(sum(e.image_weight), 0)
    ),
    'awScoreScale', 'signed_v2'
  )
  from eligible_images e
  where e.image_weight > 0;
$$;

revoke all on function public.get_profile_aw_metrics_v2(uuid) from public;
grant execute on function public.get_profile_aw_metrics_v2(uuid) to authenticated;

commit;
