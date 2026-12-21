-- 034: roll number. Often issued weeks after joining, so it is optional on the application and on the student, and can be set later.
-- It lives only on the student record; every screen reads it from there, so one change shows everywhere.

alter table adm.applications add column roll_no text check (roll_no is null or length(roll_no) between 1 and 30);
alter table sis.students     add column roll_no text check (roll_no is null or length(roll_no) between 1 and 30);
create unique index students_roll_uq on sis.students (college_id, upper(roll_no)) where roll_no is not null;

insert into platform.permissions(code, description) values ('students.roll_no', 'Set or change a student''s roll number');
insert into platform.role_template_permissions values
  ('principal_admin', 'students.roll_no'), ('registrar', 'students.roll_no'), ('office_staff', 'students.roll_no'), ('clerk', 'students.roll_no');
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, 'students.roll_no' from platform.roles r where r.code in ('principal_admin', 'registrar', 'office_staff', 'clerk')
  on conflict do nothing;
