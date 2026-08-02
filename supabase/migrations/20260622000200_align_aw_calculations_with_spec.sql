/*
 * Align AW calculations with "zakladni logika-5-prehledne.odt".
 *
 * Main responsibilities:
 * - provide one canonical normalized guess-accuracy function
 * - snapshot the guesser's Bayesian weight before every new guess
 * - keep stored historical guess weights immutable
 * - recompute guesser and image aggregates from their source rows
 * - weight profile AW metrics by the total stored guess weight of each image
 * - make the gamified feed use the same normalized accuracy definition
 */

begin;

create or replace function public.aw_max_err_for_age(p_real_age numeric)
returns numeric
language sql
immutable
strict
as $$
  select greatest(p_real_age - 16, 116 - p_real_age);
$$;

create or replace function public.aw_guess_accuracy(
  p_guessed_age numeric,
  p_real_age numeric
)
returns numeric
language sql
immutable
strict
as $$
  select greatest(
    0::numeric,
    least(
      100::numeric,
      100::numeric * (
        1::numeric
        - abs(p_guessed_age - p_real_age)
          / nullif(public.aw_max_err_for_age(p_real_age), 0)
      )
    )
  );
$$;

comment on function public.aw_guess_accuracy(numeric, numeric) is
  'Official AW accuracy: clamp(100 * (1 - abs(guess-real)/max(real-16,116-real)), 0, 100).';

create or replace function public.aw_recompute_guesser_aggregates(p_user_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.user_profiles up
  set
    aw_guesses_count = source.guess_count,
    aw_accuracy_sum = source.accuracy_sum
  from (
    select
      count(g.id)::integer as guess_count,
      coalesce(sum(public.aw_guess_accuracy(g.guessed_age, i.real_age_years)), 0)::numeric as accuracy_sum
    from public.age_guesses g
    join public.images i on i.id = g.image_id
    where g.guesser_user_id = p_user_id
      and i.real_age_years between 16 and 116
  ) source
  where up.user_id = p_user_id;
$$;

create or replace function public.aw_recompute_image_aggregates(p_image_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_real_age numeric;
  v_guess_count integer;
  v_avg_guessed_age numeric;
  v_weight_sum numeric;
  v_aw_score_norm numeric;
  v_aw_age numeric;
begin
  select i.real_age_years
  into v_real_age
  from public.images i
  where i.id = p_image_id;

  if not found then
    return;
  end if;

  select
    count(g.id)::integer,
    avg(g.guessed_age)::numeric,
    coalesce(sum(g.weight_at_guess), 0)::numeric,
    case
      when coalesce(sum(g.weight_at_guess), 0) > 0
        and public.aw_max_err_for_age(v_real_age) > 0
      then (
        sum(
          ((g.guessed_age - v_real_age) / public.aw_max_err_for_age(v_real_age))
          * g.weight_at_guess
        ) / sum(g.weight_at_guess)
      )::numeric
      else null
    end
  into v_guess_count, v_avg_guessed_age, v_weight_sum, v_aw_score_norm
  from public.age_guesses g
  where g.image_id = p_image_id;

  v_aw_age := case
    when v_weight_sum > 0 and v_aw_score_norm is not null
      then greatest(16::numeric, least(116::numeric,
        v_real_age + v_aw_score_norm * public.aw_max_err_for_age(v_real_age)
      ))
    else null
  end;

  update public.images
  set
    guesses_count = v_guess_count,
    avg_guessed_age = v_avg_guessed_age,
    aw_age_image = v_aw_age
  where id = p_image_id;
end;
$$;

create or replace function public.aw_prepare_guess_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_guess_count integer;
  v_accuracy_sum numeric;
begin
  if new.guesser_user_id is null then
    raise exception 'AW guesser_user_id is required';
  end if;

  new.guessed_age := greatest(16, least(116, new.guessed_age));

  select
    coalesce(up.aw_guesses_count, 0),
    coalesce(up.aw_accuracy_sum, 0)
  into v_guess_count, v_accuracy_sum
  from public.user_profiles up
  where up.user_id = new.guesser_user_id
  for update;

  if not found then
    raise exception 'AW profile for guesser % does not exist', new.guesser_user_id;
  end if;

  new.weight_at_guess := greatest(
    0::numeric,
    least(
      1::numeric,
      ((5::numeric * 60::numeric) + v_accuracy_sum)
      / (5::numeric + v_guess_count)
      / 100::numeric
    )
  );

  return new;
end;
$$;

create or replace function public.aw_keep_guess_weight_immutable()
returns trigger
language plpgsql
as $$
begin
  if new.weight_at_guess is distinct from old.weight_at_guess then
    raise exception 'weight_at_guess is an immutable AW snapshot';
  end if;
  return new;
end;
$$;

create or replace function public.aw_recompute_after_guess_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.aw_recompute_guesser_aggregates(old.guesser_user_id);
    perform public.aw_recompute_image_aggregates(old.image_id);
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    if tg_op <> 'UPDATE' or new.guesser_user_id is distinct from old.guesser_user_id then
      perform public.aw_recompute_guesser_aggregates(new.guesser_user_id);
    end if;
    if tg_op <> 'UPDATE' or new.image_id is distinct from old.image_id then
      perform public.aw_recompute_image_aggregates(new.image_id);
    end if;
  end if;

  return null;
end;
$$;

drop trigger if exists zz_aw_prepare_guess_snapshot on public.age_guesses;
create trigger zz_aw_prepare_guess_snapshot
before insert on public.age_guesses
for each row execute function public.aw_prepare_guess_snapshot();

drop trigger if exists zz_aw_keep_guess_weight_immutable on public.age_guesses;
create trigger zz_aw_keep_guess_weight_immutable
before update of weight_at_guess on public.age_guesses
for each row execute function public.aw_keep_guess_weight_immutable();

drop trigger if exists zz_aw_recompute_after_guess_change on public.age_guesses;
create constraint trigger zz_aw_recompute_after_guess_change
after insert or update or delete on public.age_guesses
deferrable initially deferred
for each row execute function public.aw_recompute_after_guess_change();

/*
 * Repair mutable aggregates from current source rows. Historical
 * age_guesses.weight_at_guess values intentionally remain unchanged.
 */
do $$
declare
  v_profile record;
  v_image record;
begin
  for v_profile in select user_id from public.user_profiles loop
    perform public.aw_recompute_guesser_aggregates(v_profile.user_id);
  end loop;

  for v_image in select id from public.images loop
    perform public.aw_recompute_image_aggregates(v_image.id);
  end loop;
end;
$$;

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

create or replace function public.get_my_power_score_v2()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with viewer as (
    select
      up.user_id,
      coalesce(up.allow_age_visible, true) as allow_age_visible
    from public.user_profiles up
    where up.user_id = auth.uid()
  ),
  guess_stats as (
    select
      count(g.id) filter (where coalesce(g.is_anonymous, false) = false)::numeric as public_guesses,
      count(g.id) filter (where coalesce(g.is_anonymous, false) = true)::numeric as anonymous_guesses,
      coalesce(avg(public.aw_guess_accuracy(g.guessed_age, i.real_age_years)), 0)::numeric as accuracy_pct,
      count(distinct g.created_at::date)::numeric as active_days
    from viewer v
    left join public.age_guesses g
      on g.guesser_user_id = v.user_id
      and g.created_at >= now() - interval '90 days'
    left join public.images i
      on i.id = g.image_id
      and i.real_age_years between 16 and 116
  ),
  upload_stats as (
    select count(i.id)::numeric as uploads
    from viewer v
    left join public.images i
      on i.uploader_user_id = v.user_id
      and i.created_at >= now() - interval '90 days'
  ),
  moderation_stats as (
    select count(e.id)::numeric as rejected_photos
    from viewer v
    left join public.image_moderation_events e
      on e.uploader_user_id = v.user_id
      and e.event_type = 'rejected_and_deleted'
      and e.created_at >= now() - interval '360 days'
  ),
  components as (
    select
      (g.accuracy_pct / 100::numeric)
        * (0.40::numeric * g.public_guesses + 0.15::numeric * g.anonymous_guesses) as a_score,
      g.active_days,
      u.uploads * 3::numeric as r_score,
      m.rejected_photos * -100::numeric as t_score,
      v.allow_age_visible
    from viewer v
    cross join guess_stats g
    cross join upload_stats u
    cross join moderation_stats m
  ),
  result as (
    select
      c.a_score,
      (
        case when c.allow_age_visible then 0.70::numeric else 0.15::numeric end
        * c.a_score
        * c.active_days / greatest(1::numeric, 90::numeric - c.active_days)
      ) as c_score,
      c.r_score,
      c.t_score
    from components c
  )
  select jsonb_build_object(
    'p_score', r.a_score + r.c_score + r.r_score + r.t_score,
    'a_score', r.a_score,
    'c_score', r.c_score,
    'r_score', r.r_score,
    't_score', r.t_score,
    'b_score', 0::numeric
  )
  from result r;
$$;

revoke all on function public.get_my_power_score_v2() from public;
grant execute on function public.get_my_power_score_v2() to authenticated;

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
    'avgAccuracyPct', acc.accuracy
  )
  from aw_metrics aw
  cross join accuracy_metric acc;
$$;

revoke all on function public.get_my_aw_metrics_v2() from public;
grant execute on function public.get_my_aw_metrics_v2() to authenticated;

/*
 * The feed RPC was introduced before aw_guess_accuracy existed. Recreate its
 * deployed definition with the canonical formula while preserving its full
 * signature, grants, visibility checks and ranking logic.
 */
do $$
declare
  v_definition text;
  v_old_expression text := '100 - abs(ag.guessed_age - img.real_age_years)';
  v_new_expression text := 'public.aw_guess_accuracy(ag.guessed_age, img.real_age_years)';
begin
  select pg_get_functiondef(p.oid)
  into v_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'get_gamified_feed_image_batch'
  order by p.oid desc
  limit 1;

  if v_definition is null then
    raise exception 'get_gamified_feed_image_batch is missing';
  end if;

  if position(v_old_expression in v_definition) = 0 then
    raise exception 'Unexpected feed accuracy expression; migration stopped safely';
  end if;

  execute replace(v_definition, v_old_expression, v_new_expression);
end;
$$;

commit;
