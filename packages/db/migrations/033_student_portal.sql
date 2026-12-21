-- 033: student logins. A student signs in and sees only their own record: profile, attendance, marks, Capabilio score, fees and payments.
-- Enforced in the database (like the teacher scope in 019), so no screen or query can leak another student's data.

-- ---------- which student is this login? ----------
alter table sis.students add column user_id uuid references platform.users(id);
create unique index students_user_uq on sis.students (college_id, user_id) where user_id is not null;

create function platform.current_student_id() returns uuid language sql stable security definer set search_path = platform, sis, pg_temp as $$
  select s.id from sis.students s
    join platform.memberships m on m.user_id = s.user_id and m.college_id = s.college_id and m.status = 'active'
    join platform.roles r on r.id = m.role_id and r.code = 'student'
   where s.user_id = platform.current_user_id() and s.college_id = platform.current_college()
   limit 1;
$$;

-- a login whose every role is "student"
create function platform.is_student_only() returns boolean language sql stable security definer set search_path = platform, pg_temp as $$
  select exists (select 1 from platform.memberships m where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active')
     and not exists (select 1 from platform.memberships m join platform.roles r on r.id = m.role_id
                      where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active' and r.code <> 'student');
$$;
grant execute on function platform.current_student_id(), platform.is_student_only() to erp_app;

-- ---------- the existing student-scoped tables (019) now narrow a student to themselves ----------
-- is_scoped_staff() treats a student-only login as scoped, and scope_student_ids() adds their own record.
create or replace function platform.is_scoped_staff() returns boolean language sql stable security definer set search_path = platform, pg_temp as $$
  select exists (select 1 from platform.memberships m where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active')
     and not exists (select 1 from platform.memberships m join platform.roles r on r.id = m.role_id
                      where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active' and r.code not in ('faculty', 'hod', 'student'));
$$;
create or replace function platform.scope_student_ids() returns uuid[] language sql stable security definer set search_path = platform, pg_temp as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select ss.student_id as x from acad.section_students ss where ss.section_id = any(platform.scope_section_ids())
    union
    select st.id from sis.students st where st.program_id = any(platform.scope_program_ids()) and exists (
      select 1 from platform.memberships m join platform.roles r on r.id = m.role_id
       where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active' and r.code = 'hod')
    union
    select platform.current_student_id()
  ) q where x is not null;
$$;

-- ---------- fees and payments: a student sees only their own ----------
do $$ declare t text; begin
  foreach t in array array['fin.fee_ledger', 'fin.payments'] loop
    execute format($p$create policy student_self on %s as restrictive
      using (not (select platform.is_student_only()) or student_id = (select platform.current_student_id()))$p$, t);
  end loop;
end $$;

-- ---------- the portal permission ----------
insert into platform.permissions(code, description) values ('portal.student', 'Use the student portal (own record only)');
-- the administrator template holds every permission; an administrator has no student record, so the portal shows them nothing
insert into platform.role_template_permissions values ('student', 'portal.student'), ('principal_admin', 'portal.student');
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, 'portal.student' from platform.roles r where r.code in ('student', 'principal_admin')
  on conflict do nothing;

-- ---------- give a student a login ----------
-- Uses the email taken at admission. The first time they sign in with that email, platform.resolve_user (018) links their account.
create function platform.grant_student_login(p_student uuid) returns uuid
language plpgsql security definer set search_path = platform, sis, pg_temp as $$
declare c uuid := platform.current_college(); s record; u uuid; r uuid;
begin
  if c is null then raise exception 'no college context'; end if;
  select id, full_name, email, user_id into s from sis.students where id = p_student and college_id = c;
  if not found then raise exception 'student not found' using errcode = 'P0002'; end if;
  if s.user_id is not null then return s.user_id; end if;
  if nullif(btrim(s.email), '') is null then raise exception 'Add an email to this student before giving them a login'; end if;
  select id into r from roles where college_id = c and code = 'student';
  if r is null then raise exception 'this college has no student role'; end if;
  select id into u from users where lower(email) = lower(s.email);
  if u is null then
    insert into users(id, email, full_name) values (gen_random_uuid(), lower(s.email), s.full_name) returning id into u;
  elsif exists (select 1 from memberships m join roles ro on ro.id = m.role_id where m.user_id = u and ro.code <> 'student')
     or exists (select 1 from sis.students o where o.user_id = u and o.id <> p_student) then
    raise exception 'That email already belongs to staff or another student';
  end if;
  insert into memberships(college_id, user_id, role_id) values (c, u, r) on conflict do nothing;
  update sis.students set user_id = u where id = p_student;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data)
    values (c, platform.current_user_id(), 'student.login_granted', 'student', p_student::text, '{}'::jsonb);
  return u;
end $$;
grant execute on function platform.grant_student_login(uuid) to erp_app;
