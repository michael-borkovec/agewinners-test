/*
 * Merge login history into the Activity statistics section.
 * Restores all former activity columns for daily, weekly and lifetime views.
 */

begin;

drop function if exists public.aw_user_activity_50_days();
drop function if exists public.get_my_login_history_stats(text);

create function public.get_my_login_history_stats(p_view text default '50d')
returns table (
  bucket_start date,
  login_times text[],
  login_count bigint,
  photos_count bigint,
  tips_count bigint,
  posts_count bigint,
  comments_count bigint,
  image_likes_given bigint,
  comment_likes_given bigint,
  image_likes_received bigint,
  comment_likes_received bigint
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

  return query
  with login_source as (
    select
      case
        when v_view = '50d' then local_at::date
        when v_view = '1y' then date_trunc('week', local_at)::date
        else make_date(extract(year from local_at)::integer, 1, 1)
      end as bucket,
      local_at
    from (
      select e.logged_in_at at time zone 'Europe/Prague' as local_at
      from public.user_login_events e
      where e.user_id = v_user_id
    ) source
    where v_view = 'life'
      or (v_view = '1y' and local_at >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year')
      or (v_view = '50d' and local_at::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49)
  ),
  logins as (
    select
      source.bucket,
      case
        when v_view = '50d' then array_agg(to_char(source.local_at, 'HH24:MI') order by source.local_at)
        else array[]::text[]
      end as times,
      count(*)::bigint as count
    from login_source source
    group by source.bucket
  ),
  photos as (
    select source.bucket, count(*)::bigint as count
    from (
      select case
        when v_view = '50d' then local_at::date
        when v_view = '1y' then date_trunc('week', local_at)::date
        else make_date(extract(year from local_at)::integer, 1, 1)
      end as bucket
      from (
        select i.created_at at time zone 'Europe/Prague' as local_at
        from public.images i
        where i.uploader_user_id = v_user_id
      ) rows
      where v_view = 'life'
        or (v_view = '1y' and local_at >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year')
        or (v_view = '50d' and local_at::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49)
    ) source
    group by source.bucket
  ),
  tips as (
    select source.bucket, count(*)::bigint as count
    from (
      select case
        when v_view = '50d' then local_at::date
        when v_view = '1y' then date_trunc('week', local_at)::date
        else make_date(extract(year from local_at)::integer, 1, 1)
      end as bucket
      from (
        select g.created_at at time zone 'Europe/Prague' as local_at
        from public.age_guesses g
        where g.guesser_user_id = v_user_id
      ) rows
      where v_view = 'life'
        or (v_view = '1y' and local_at >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year')
        or (v_view = '50d' and local_at::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49)
    ) source
    group by source.bucket
  ),
  posts as (
    select source.bucket, count(*)::bigint as count
    from (
      select case
        when v_view = '50d' then local_at::date
        when v_view = '1y' then date_trunc('week', local_at)::date
        else make_date(extract(year from local_at)::integer, 1, 1)
      end as bucket
      from (
        select p.created_at at time zone 'Europe/Prague' as local_at
        from public.posts p
        where p.author_user_id = v_user_id
      ) rows
      where v_view = 'life'
        or (v_view = '1y' and local_at >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year')
        or (v_view = '50d' and local_at::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49)
    ) source
    group by source.bucket
  ),
  comments as (
    select source.bucket, count(*)::bigint as count
    from (
      select case
        when v_view = '50d' then local_at::date
        when v_view = '1y' then date_trunc('week', local_at)::date
        else make_date(extract(year from local_at)::integer, 1, 1)
      end as bucket
      from (
        select c.created_at at time zone 'Europe/Prague' as local_at
        from public.comments c
        where c.author_user_id = v_user_id
          and coalesce(c.is_deleted, false) = false
      ) rows
      where v_view = 'life'
        or (v_view = '1y' and local_at >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year')
        or (v_view = '50d' and local_at::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49)
    ) source
    group by source.bucket
  ),
  image_likes_given_rows as (
    select source.bucket, count(*)::bigint as count
    from (
      select case
        when v_view = '50d' then local_at::date
        when v_view = '1y' then date_trunc('week', local_at)::date
        else make_date(extract(year from local_at)::integer, 1, 1)
      end as bucket
      from (
        select il.created_at at time zone 'Europe/Prague' as local_at
        from public.image_likes il
        where il.user_id = v_user_id
      ) rows
      where v_view = 'life'
        or (v_view = '1y' and local_at >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year')
        or (v_view = '50d' and local_at::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49)
    ) source
    group by source.bucket
  ),
  image_likes_received_rows as (
    select source.bucket, count(*)::bigint as count
    from (
      select case
        when v_view = '50d' then local_at::date
        when v_view = '1y' then date_trunc('week', local_at)::date
        else make_date(extract(year from local_at)::integer, 1, 1)
      end as bucket
      from (
        select il.created_at at time zone 'Europe/Prague' as local_at
        from public.image_likes il
        join public.images i on i.id = il.image_id
        where i.uploader_user_id = v_user_id
      ) rows
      where v_view = 'life'
        or (v_view = '1y' and local_at >= (current_timestamp at time zone 'Europe/Prague') - interval '1 year')
        or (v_view = '50d' and local_at::date >= (current_timestamp at time zone 'Europe/Prague')::date - 49)
    ) source
    group by source.bucket
  ),
  no_comment_likes as (
    select 0::bigint as count
  )
  select
    l.bucket,
    l.times,
    l.count,
    coalesce(ph.count, 0)::bigint,
    coalesce(t.count, 0)::bigint,
    coalesce(p.count, 0)::bigint,
    coalesce(c.count, 0)::bigint,
    coalesce(ilg.count, 0)::bigint,
    0::bigint,
    coalesce(ilr.count, 0)::bigint,
    0::bigint
  from logins l
  left join photos ph on ph.bucket = l.bucket
  left join tips t on t.bucket = l.bucket
  left join posts p on p.bucket = l.bucket
  left join comments c on c.bucket = l.bucket
  left join image_likes_given_rows ilg on ilg.bucket = l.bucket
  left join image_likes_received_rows ilr on ilr.bucket = l.bucket
  cross join no_comment_likes
  order by l.bucket desc;
end;
$$;

revoke all on function public.get_my_login_history_stats(text) from public;
grant execute on function public.get_my_login_history_stats(text) to authenticated;

commit;
