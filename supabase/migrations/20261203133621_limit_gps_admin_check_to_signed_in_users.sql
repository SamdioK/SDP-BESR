-- The administrator check is required by signed-in application workflows,
-- but must not be callable by unauthenticated visitors.
begin;
revoke execute on function public.is_gps_admin() from public, anon;
grant execute on function public.is_gps_admin() to authenticated, service_role;
commit;
