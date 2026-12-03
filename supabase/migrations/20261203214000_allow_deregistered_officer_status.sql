begin;
alter table public.sdp_user_access
  drop constraint if exists sdp_user_access_account_status_check;
alter table public.sdp_user_access
  add constraint sdp_user_access_account_status_check
  check (account_status = any (array['pending','active','suspended','deregistered']::text[]));
commit;
