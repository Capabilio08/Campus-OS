-- 021: internal marks are entered by the teacher of the class, submitted to the head of department, and locked once approved.
create table exam.mark_sheets (
  offering_id uuid primary key references acad.offerings(id),
  college_id uuid not null references platform.colleges(id),
  status text not null default 'draft' check (status in ('draft','submitted','approved','returned')),
  note text check (note is null or length(note) <= 300),
  submitted_at timestamptz, submitted_by uuid references platform.users(id),
  reviewed_at timestamptz, reviewed_by uuid references platform.users(id),
  updated_at timestamptz not null default now()
);
alter table exam.mark_sheets enable row level security;
alter table exam.mark_sheets force row level security;
create policy tenant_isolation on exam.mark_sheets using (college_id = platform.current_college()) with check (college_id = platform.current_college());
grant select, insert, update on exam.mark_sheets to erp_app;

insert into platform.permissions(code, description) values
  ('exams.enter', 'Enter internal marks for the classes you teach'),
  ('exams.approve', 'Review and approve mark sheets');
insert into platform.role_template_permissions values
  ('faculty','exams.enter'),('hod','exams.enter'),('hod','exams.approve'),('principal_admin','exams.enter'),('principal_admin','exams.approve'),('registrar','exams.approve')
  on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where tp.permission_code in ('exams.enter', 'exams.approve') on conflict do nothing;
