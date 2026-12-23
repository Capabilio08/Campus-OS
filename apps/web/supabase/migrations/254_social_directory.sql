-- One row per person who can use the community, tying their sign-in id to their student or staff record (matched by email).
create or replace view social.directory as
  (select distinct on (s.college_id, a.id)
          a.id as auth_id, s.college_id, s.full_name, 'student'::text as kind, coalesce(p.stream, p.name) as sub, null::uuid as platform_id, lower(s.email) as email, (s.status = 'active') as active
     from sis.students s join acad.programs p on p.id = s.program_id join auth.users a on lower(a.email) = lower(s.email)
    order by s.college_id, a.id)
  union all
  (select distinct on (m.college_id, a.id)
          a.id, m.college_id, u.full_name, 'staff'::text, coalesce(h.designation, 'Staff'), u.id, lower(u.email), (m.status = 'active')
     from platform.users u join platform.memberships m on m.user_id = u.id join auth.users a on lower(a.email) = lower(u.email)
     left join hr.staff h on h.user_id = u.id and h.college_id = m.college_id
    order by m.college_id, a.id);
