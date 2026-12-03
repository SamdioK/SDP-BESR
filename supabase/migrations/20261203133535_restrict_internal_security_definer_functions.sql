-- Restrict direct API execution of internal trigger/event-trigger functions.
-- Their attached triggers continue to execute as configured.
begin;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
revoke execute on function public.sdp_camera_write_audit() from public, anon, authenticated;
revoke execute on function public.sdp_em_audit_change() from public, anon, authenticated;
revoke execute on function public.sdp_handle_new_auth_user() from public, anon, authenticated;
commit;
