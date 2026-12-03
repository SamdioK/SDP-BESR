-- SDP-BESR migration-history reconciliation
-- The legacy schema was already installed and verified in Supabase before its
-- original migration records were restored. This migration is intentionally
-- non-destructive: it asserts key schema objects and records the historical
-- migrations as applied. It does not recreate tables or alter operational data.

begin;

do $$
declare missing text[];
begin
  select array_agg(x.name) into missing
  from (values
    ('election_cycles'),('election_contests'),('political_parties'),
    ('election_contest_parties'),('election_candidates'),('election_configuration_audit'),
    ('camera_devices'),('camera_assignments'),('camera_stream_sessions'),
    ('camera_device_audit'),('camera_access_logs'),('camera_incidents'),
    ('sdp_user_access'),('sdp_access_audit')
  ) as x(name)
  where to_regclass('public.' || x.name) is null;

  if missing is not null then
    raise exception 'Migration history repair stopped; missing tables: %', missing;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.camera_assignments'::regclass
      and conname='camera_assignments_polling_unit_id_fkey'
      and contype='f' and convalidated
  ) then
    raise exception 'Migration history repair stopped; verified polling-unit foreign key is missing.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid='public.election_cycles'::regclass
      and tgname='sdp_em_audit_election_cycles' and not tgisinternal
  ) then
    raise exception 'Migration history repair stopped; election audit trigger is missing.';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid='public.camera_devices'::regclass
      and tgname='sdp_camera_audit_camera_devices' and not tgisinternal
  ) then
    raise exception 'Migration history repair stopped; camera audit trigger is missing.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='sdp_user_access'
      and policyname='sdp_user_access_read_own'
  ) then
    raise exception 'Migration history repair stopped; access self-read policy is missing.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='sdp_access_audit'
      and policyname='sdp_access_audit_admin_read'
  ) then
    raise exception 'Migration history repair stopped; access audit policy is missing.';
  end if;
end $$;

insert into supabase_migrations.schema_migrations (version, name)
values
  ('202611010001', 'election_management'),
  ('202611030001', 'live_camera_network'),
  ('202611040001', 'camera_phase2_integration'),
  ('202611050001', 'sdp_multi_user_access'),
  ('202611060001', 'sdp_access_audit')
on conflict (version) do nothing;

commit;
