-- Campus OS: one database. Link each ERP college to its Capabilio institution, and give ERP staff
-- the matching /org membership (matched by email; accounts that do not exist yet are left for sign-up).
alter table platform.colleges add column if not exists institution_id uuid unique references public.institutions(id) on delete set null;

update platform.colleges set institution_id = '848e24ad-e93a-4bad-a5f0-338f134faa78'
 where upper(name) like '%MIC COLLEGE OF TECHNOLOGY%' and institution_id is null;

-- ERP role -> Capabilio org role. Other ERP roles (clerk, accountant, librarian, driver, ...) get access
-- through Campus OS module permissions in a later phase, not an org role.
insert into public.institution_memberships (user_id, institution_id, role, status)
select p.id, c.institution_id,
       case r.code when 'principal_admin' then 'principal' when 'registrar' then 'vice_principal'
                   when 'hod' then 'hod' when 'faculty' then 'faculty' when 'pe_coordinator' then 'tpo' end::public.app_role,
       'active'
  from platform.memberships m
  join platform.colleges c on c.id = m.college_id and c.institution_id is not null
  join platform.roles r on r.id = m.role_id and r.code in ('principal_admin','registrar','hod','faculty','pe_coordinator')
  join platform.users u on u.id = m.user_id
  join auth.users a on lower(a.email) = lower(u.email)
  join public.profiles p on p.id = a.id
 where m.status = 'active'
on conflict (user_id, institution_id) do nothing;

-- Login routes on profiles.primary_role; org membership alone does not change it. Align both for linked ERP staff.
update public.institution_memberships m set status = 'active'
  from platform.colleges c, platform.users u, auth.users a
 where c.institution_id = m.institution_id and lower(u.email) = lower(a.email) and a.id = m.user_id
   and m.status = 'pending' and m.role <> 'student';

update public.profiles p set primary_role = m.role::text::public.app_role
  from public.institution_memberships m
 where m.user_id = p.id and m.status = 'active' and m.role in ('principal','vice_principal','hod','faculty','tpo')
   and m.institution_id = '848e24ad-e93a-4bad-a5f0-338f134faa78' and p.primary_role = 'student';
