/*
 * Login-history statistics for daily, weekly and lifetime views.
 * Aggregates timestamps and authored activity in the Europe/Prague timezone.
 */

begin;

create or replace function public.get_my_login_history_stats(p_view text default '50d')
returns table (
  bucket_start date,
  login_times text[],
  login_count bigint,
  tips_count bigint,
  posts_count bigint,
  comments_count bigint
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_view text := lower(coalesce(p_view, '50d'));
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  if v_view not in ('50d', '1y', 'life') then
    raise exception 'invalid_login_history_view';
  end if;

  if v_view = '50d' then
    return query
    with logins as (
      select
        (e.logged_in_at at time zone 'Europe/Prague')::date as day,
        array_agg(
          to_char(e.logged_in_at at time zone 'Europe/Prague', 'HH24:MI')
          order by e.logged_in_at
        ) as times,
        count(*)::bigint as count
      from public.user_login_events e
      where e.user_id = v_user_id
        and (e.logged_in_at at time zone 'Europe/Prague')::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49
      group by 1
    ),
    tips as (
      select (g.created_at at time zone 'Europe/Prague')::date as day, count(*)::bigint as count
      from public.age_guesses g
      where g.guesser_user_id = v_user_id
        and (g.created_at at time zone 'Europe/Prague')::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49
      group by 1
    ),
    posts as (
      select (p.created_at at time zone 'Europe/Prague')::date as day, count(*)::bigint as count
      from public.posts p
      where p.author_user_id = v_user_id
        and (p.created_at at time zone 'Europe/Prague')::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49
      group by 1
    ),
    comments as (
      select (c.created_at at time zone 'Europe/Prague')::date as day, count(*)::bigint as count
      from public.comments c
      where c.author_user_id = v_user_id
        and coalesce(c.is_deleted, false) = false
        and (c.created_at at time zone 'Europe/Prague')::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49
      group by 1
    )
    select
      l.day,
      l.times,
      l.count,
      coalesce(t.count, 0)::bigint,
      coalesce(p.count, 0)::bigint,
      coalesce(c.count, 0)::bigint
    from logins l
    left join tips t on t.day = l.day
    left join posts p on p.day = l.day
    left join comments c on c.day = l.day
    order by l.day desc;
    return;
  end if;

  if v_view = '1y' then
    return query
    with logins as (
      select
        date_trunc('week', e.logged_in_at at time zone 'Europe/Prague')::date as week_start,
        count(*)::bigint as count
      from public.user_login_events e
      where e.user_id = v_user_id
        and (e.logged_in_at at time zone 'Europe/Prague') >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year'
      group by 1
    ),
    tips as (
      select date_trunc('week', g.created_at at time zone 'Europe/Prague')::date as week_start, count(*)::bigint as count
      from public.age_guesses g
      where g.guesser_user_id = v_user_id
        and (g.created_at at time zone 'Europe/Prague') >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year'
      group by 1
    ),
    posts as (
      select date_trunc('week', p.created_at at time zone 'Europe/Prague')::date as week_start, count(*)::bigint as count
      from public.posts p
      where p.author_user_id = v_user_id
        and (p.created_at at time zone 'Europe/Prague') >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year'
      group by 1
    ),
    comments as (
      select date_trunc('week', c.created_at at time zone 'Europe/Prague')::date as week_start, count(*)::bigint as count
      from public.comments c
      where c.author_user_id = v_user_id
        and coalesce(c.is_deleted, false) = false
        and (c.created_at at time zone 'Europe/Prague') >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year'
      group by 1
    )
    select
      l.week_start,
      array[]::text[],
      l.count,
      coalesce(t.count, 0)::bigint,
      coalesce(p.count, 0)::bigint,
      coalesce(c.count, 0)::bigint
    from logins l
    left join tips t on t.week_start = l.week_start
    left join posts p on p.week_start = l.week_start
    left join comments c on c.week_start = l.week_start
    order by l.week_start desc;
    return;
  end if;

  return query
  with logins as (
    select make_date(extract(year from e.logged_in_at at time zone 'Europe/Prague')::integer, 1, 1) as year_start, count(*)::bigint as count
    from public.user_login_events e
    where e.user_id = v_user_id
    group by 1
  ),
  tips as (
    select make_date(extract(year from g.created_at at time zone 'Europe/Prague')::integer, 1, 1) as year_start, count(*)::bigint as count
    from public.age_guesses g
    where g.guesser_user_id = v_user_id
    group by 1
  ),
  posts as (
    select make_date(extract(year from p.created_at at time zone 'Europe/Prague')::integer, 1, 1) as year_start, count(*)::bigint as count
    from public.posts p
    where p.author_user_id = v_user_id
    group by 1
  ),
  comments as (
    select make_date(extract(year from c.created_at at time zone 'Europe/Prague')::integer, 1, 1) as year_start, count(*)::bigint as count
    from public.comments c
    where c.author_user_id = v_user_id
      and coalesce(c.is_deleted, false) = false
    group by 1
  )
  select
    l.year_start,
    array[]::text[],
    l.count,
    coalesce(t.count, 0)::bigint,
    coalesce(p.count, 0)::bigint,
    coalesce(c.count, 0)::bigint
  from logins l
  left join tips t on t.year_start = l.year_start
  left join posts p on p.year_start = l.year_start
  left join comments c on c.year_start = l.year_start
  order by l.year_start desc;
end;
$$;

revoke all on function public.get_my_login_history_stats(text) from public;
grant execute on function public.get_my_login_history_stats(text) to authenticated;

commit;
