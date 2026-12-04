ALTER TABLE public.sdp_access_audit
  DROP CONSTRAINT IF EXISTS sdp_access_audit_action_check;

ALTER TABLE public.sdp_access_audit
  ADD CONSTRAINT sdp_access_audit_action_check
  CHECK (action = ANY (ARRAY[
    'approved'::text,
    'suspended'::text,
    'reinstated'::text,
    'invitation_resent'::text
  ]));
