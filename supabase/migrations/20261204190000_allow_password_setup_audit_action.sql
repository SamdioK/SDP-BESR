-- Permit auditing password setup/recovery email dispatches.
ALTER TABLE public.sdp_access_audit
  DROP CONSTRAINT IF EXISTS sdp_access_audit_action_check;

ALTER TABLE public.sdp_access_audit
  ADD CONSTRAINT sdp_access_audit_action_check
  CHECK (
    action = ANY (
      ARRAY[
        'approved',
        'suspended',
        'reinstated',
        'invitation_resent',
        'password_setup_link_sent'
      ]::text[]
    )
  );
