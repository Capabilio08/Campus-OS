-- Remarks come from staff only, each labelled with who wrote them. Wardens and the physical activity coordinator can now write them for their students.
alter table sis.student_remarks add column if not exists author_name text;
alter table sis.student_remarks drop constraint if exists student_remarks_category_check;
alter table sis.student_remarks add constraint student_remarks_category_check check (category in ('academic','discipline','physical','achievement','general','hostel'));
insert into platform.role_permissions (college_id, role_id, permission_code)
select r.college_id, r.id, p from platform.roles r cross join unnest(array['students.read','students.remark']) p
 where r.college_id is not null and r.code in ('hostel_warden','pe_coordinator')
   and not exists (select 1 from platform.role_permissions x where x.role_id=r.id and x.permission_code=p);
-- Students join clubs and say they will attend events themselves.
create table if not exists campus_ops.club_members (club_id uuid not null references campus_ops.clubs(id) on delete cascade, student_id uuid not null references sis.students(id) on delete cascade, college_id uuid not null, joined_on date not null default current_date, primary key (club_id, student_id));
create table if not exists campus_ops.event_rsvps (event_id uuid not null references campus_ops.campus_events(id) on delete cascade, student_id uuid not null references sis.students(id) on delete cascade, college_id uuid not null, created_at timestamptz not null default now(), primary key (event_id, student_id));
