alter table public.sdp_user_access drop constraint if exists sdp_user_access_role_check;
alter table public.sdp_user_access
  add constraint sdp_user_access_role_check
  check (role = any (array[
    'super_admin',
    'gps_admin',
    'situation_room_admin',
    'camera_admin',
    'lga_camera_coordinator',
    'ward_camera_focal_officer',
    'camera_operator',
    'lga_coordinator',
    'ward_officer',
    'incident_verifier',
    'evidence_officer',
    'legal_officer',
    'read_only'
  ]::text[]));
