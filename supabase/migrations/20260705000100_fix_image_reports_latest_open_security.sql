-- Fix Supabase Advisor warning:
-- public.image_reports_latest_open must not run as SECURITY DEFINER.
-- security_invoker makes the view use the permissions/RLS context of the caller.

do $$
begin
  if to_regclass('public.image_reports_latest_open') is not null then
    execute 'alter view public.image_reports_latest_open set (security_invoker = true)';
  end if;
end $$;
