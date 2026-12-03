-- Restrict direct polling-unit reads to each user's approved geography.
-- GPS administrators retain statewide access. Other users need an active
-- SDP-BESR access record and are limited to their assigned scope.

begin;

drop policy if exists "Authenticated users can view Benue polling units"
  on public.benue_polling_units;

create policy "Authorised users can view polling units within scope"
on public.benue_polling_units
for select
to authenticated
using (
  public.is_gps_admin()
  or exists (
    select 1
    from public.sdp_user_access a
    where a.user_id = auth.uid()
      and a.account_status = 'active'
      and (
        a.scope_type = 'state'
        or (
          a.scope_type = 'lga'
          and a.scope_value = benue_polling_units.lga_name
        )
        or (
          a.scope_type = 'ward'
          and benue_polling_units.lga_name = split_part(a.scope_value, '|', 1)
          and benue_polling_units.ward_code::text = split_part(a.scope_value, '|', 2)
        )
        or (
          a.scope_type = 'polling_unit'
          and benue_polling_units.full_code = a.scope_value
        )
      )
  )
);

comment on policy "Authorised users can view polling units within scope"
on public.benue_polling_units is
'GPS administrators retain statewide access. Other authenticated users must have an active SDP-BESR access record and may only read polling units inside their approved state, LGA, ward or polling-unit scope.';

commit;
