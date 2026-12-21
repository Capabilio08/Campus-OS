-- 019: a teacher sees only the students and classes they teach; a head of department sees their department.
-- Everyone else (principal, registrar, accounts, management...) sees the whole college. Enforced in the database, so every screen and
-- every query follows it, not just the ones that remember to filter.

create function platform.is_scoped_staff() returns boolean language sql stable security definer set search_path = platform, pg_temp as $$
  select exists (select 1 from platform.memberships m where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active')
     and not exists (select 1 from platform.memberships m join platform.roles r on r.id = m.role_id
                      where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active' and r.code not in ('faculty', 'hod'));
$$;
create function platform.scope_all() returns boolean language sql stable security definer set search_path = platform, pg_temp as $$ select not platform.is_scoped_staff(); $$;

create function platform.scope_section_ids() returns uuid[] language sql stable security definer set search_path = platform, pg_temp as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select o.section_id as x from acad.offerings o where o.college_id = platform.current_college() and o.faculty_id = platform.current_user_id()
    union
    select s.id from acad.sections s join acad.programs p on p.id = s.program_id
     where s.college_id = platform.current_college()
       and p.department_id = (select hs.department_id from hr.staff hs where hs.user_id = platform.current_user_id() and hs.college_id = platform.current_college())
       and exists (select 1 from platform.memberships m join platform.roles r on r.id = m.role_id
                    where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active' and r.code = 'hod')
  ) q;
$$;

create function platform.scope_program_ids() returns uuid[] language sql stable security definer set search_path = platform, pg_temp as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select s.program_id as x from acad.sections s where s.id = any(platform.scope_section_ids())
    union
    select p.id from acad.programs p
     where p.college_id = platform.current_college()
       and p.department_id = (select hs.department_id from hr.staff hs where hs.user_id = platform.current_user_id() and hs.college_id = platform.current_college())
       and exists (select 1 from platform.memberships m join platform.roles r on r.id = m.role_id
                    where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active' and r.code = 'hod')
  ) q;
$$;

create function platform.scope_student_ids() returns uuid[] language sql stable security definer set search_path = platform, pg_temp as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select ss.student_id as x from acad.section_students ss where ss.section_id = any(platform.scope_section_ids())
    union
    select st.id from sis.students st where st.program_id = any(platform.scope_program_ids()) and exists (
      select 1 from platform.memberships m join platform.roles r on r.id = m.role_id
       where m.user_id = platform.current_user_id() and m.college_id = platform.current_college() and m.status = 'active' and r.code = 'hod')
  ) q;
$$;
grant execute on function platform.is_scoped_staff(), platform.scope_all(), platform.scope_section_ids(), platform.scope_program_ids(), platform.scope_student_ids() to erp_app;

-- a restrictive policy: it narrows what the tenant policy already allows
do $$ declare t text; col text; begin
  foreach t in array array['sis.students','sis.guardians','sis.student_events','sis.student_remarks','sis.portfolio_items','att.course_attendance','att.marks',
                           'exam.course_results','exam.semester_results','campus.student_services','perf.capabilio_snapshots'] loop
    col := case when t = 'sis.students' then 'id' else 'student_id' end;
    execute format($p$create policy staff_scope on %s as restrictive
      using ((select platform.scope_all()) or %I = any(coalesce((select platform.scope_student_ids()), '{}'::uuid[])))$p$, t, col);
  end loop;
end $$;
