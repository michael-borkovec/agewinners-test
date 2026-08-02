/*
 * File purpose
 * - Enable RLS on public.comments and enforce comment access in the database.
 * Main responsibilities
 * - Let authenticated viewers read comments only when they can view the target content.
 * - Let authenticated viewers create comments only for visible post/image/story targets.
 * - Keep direct client updates/deletes denied; server routes may still use service role after checks.
 * Related APIs, components, or modules
 * - lib/api/comments.ts
 * - app/api/comments/[commentId]/route.ts
 */

begin;

create or replace function public.can_view_image_for_comment(
  p_image_id bigint,
  p_post_id bigint,
  p_viewer_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with image_ctx as (
    select
      i.id,
      i.uploader_user_id,
      coalesce(i.visibility, 'everyone') as image_visibility,
      coalesce(i.hidden_by_suspension, false) as hidden_by_suspension,
      coalesce(i.hidden_by_admin, false) as hidden_by_admin
    from public.images i
    where i.id = p_image_id
  )
  select exists (
    select 1
    from image_ctx ic
    where p_viewer_id is not null
      and ic.hidden_by_suspension = false
      and ic.hidden_by_admin = false
      and exists (
        select 1
        from public.post_images pi
        where pi.image_id = ic.id
          and pi.post_id = p_post_id
      )
      and (
        public.is_privileged_viewer(p_viewer_id)
        or (
          public.can_view_post_for_story(p_post_id, p_viewer_id)
          and (
            ic.uploader_user_id = p_viewer_id
            or ic.image_visibility = 'everyone'
            or (
              ic.image_visibility = 'contacts'
              and public.are_accepted_contacts(p_viewer_id, ic.uploader_user_id)
            )
          )
        )
      )
  );
$$;

create or replace function public.can_view_story_for_comment(
  p_story_id bigint,
  p_post_id bigint,
  p_viewer_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.post_stories ps
    where ps.id = p_story_id
      and ps.post_id = p_post_id
      and coalesce(ps.hidden_by_moderation, false) = false
      and coalesce(ps.hidden_by_suspension, false) = false
      and public.can_view_post_for_story(ps.post_id, p_viewer_id)
  );
$$;

create or replace function public.can_reply_to_comment(
  p_parent_comment_id bigint,
  p_target_type text,
  p_post_id bigint,
  p_image_id bigint,
  p_story_id bigint
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_parent_comment_id is null
    or exists (
      select 1
      from public.comments parent
      where parent.id = p_parent_comment_id
        and coalesce(parent.is_deleted, false) = false
        and coalesce(parent.is_hidden_by_moderation, false) = false
        and coalesce(parent.hidden_by_suspension, false) = false
        and parent.target_type = p_target_type
        and parent.post_id is not distinct from p_post_id
        and parent.image_id is not distinct from p_image_id
        and parent.story_id is not distinct from p_story_id
    );
$$;

revoke all on function public.can_view_image_for_comment(bigint, bigint, uuid) from public;
revoke all on function public.can_view_story_for_comment(bigint, bigint, uuid) from public;
revoke all on function public.can_reply_to_comment(bigint, text, bigint, bigint, bigint) from public;

grant execute on function public.can_view_image_for_comment(bigint, bigint, uuid) to authenticated;
grant execute on function public.can_view_story_for_comment(bigint, bigint, uuid) to authenticated;
grant execute on function public.can_reply_to_comment(bigint, text, bigint, bigint, bigint) to authenticated;

alter table public.comments enable row level security;

drop policy if exists "comments_select_visible" on public.comments;
create policy "comments_select_visible"
  on public.comments
  for select
  to authenticated
  using (
    coalesce(is_deleted, false) = false
    and coalesce(is_hidden_by_moderation, false) = false
    and coalesce(hidden_by_suspension, false) = false
    and (
      (
        target_type = 'post'
        and post_id is not null
        and image_id is null
        and story_id is null
        and public.can_view_post_for_story(post_id, auth.uid())
      )
      or (
        target_type = 'image'
        and post_id is not null
        and image_id is not null
        and story_id is null
        and public.can_view_image_for_comment(image_id, post_id, auth.uid())
      )
      or (
        target_type = 'story'
        and post_id is not null
        and image_id is null
        and story_id is not null
        and public.can_view_story_for_comment(story_id, post_id, auth.uid())
      )
    )
  );

drop policy if exists "comments_insert_visible_target" on public.comments;
create policy "comments_insert_visible_target"
  on public.comments
  for insert
  to authenticated
  with check (
    auth.uid() = author_user_id
    and coalesce(is_deleted, false) = false
    and coalesce(is_hidden_by_moderation, false) = false
    and coalesce(hidden_by_suspension, false) = false
    and char_length(trim(body)) between 1 and 1000
    and public.can_reply_to_comment(parent_comment_id, target_type, post_id, image_id, story_id)
    and (
      (
        target_type = 'post'
        and post_id is not null
        and image_id is null
        and story_id is null
        and public.can_view_post_for_story(post_id, auth.uid())
      )
      or (
        target_type = 'image'
        and post_id is not null
        and image_id is not null
        and story_id is null
        and public.can_view_image_for_comment(image_id, post_id, auth.uid())
      )
      or (
        target_type = 'story'
        and post_id is not null
        and image_id is null
        and story_id is not null
        and public.can_view_story_for_comment(story_id, post_id, auth.uid())
      )
    )
  );

commit;
