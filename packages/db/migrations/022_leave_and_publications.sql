-- 022: student leave and on-duty requests, and the papers and research a staff member publishes on their profile.
alter table hr.staff_profiles rename column linkedin_url to capabilio_url;
alter table hr.staff_profiles drop constraint if exists staff_profiles_linkedin_url_check;
alter table hr.staff_profiles add constraint staff_profiles_capabilio_url_check check (capabilio_url is null or capabilio_url ~ '^https?://');

create table hr.staff_publications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  user_id uuid not null references platform.users(id),
  title text not null check (length(title) between 2 and 200),
  kind text not null check (kind in ('paper','thesis','research','book','patent','other')),
  url text check (url is null or url ~ '^https?://'),
  venue text check (venue is null or length(venue) <= 120),
  year int check (year is null or year between 1950 and 2100),
  created_at timestamptz not null default now()
);
create index on hr.staff_publications (user_id, year desc);
alter table hr.staff_publications enable row level security;
alter table hr.staff_publications force row level security;
create policy tenant_isolation on hr.staff_publications using (college_id = platform.current_college()) with check (college_id = platform.current_college());
create policy own_insert on hr.staff_publications as restrictive for insert with check (user_id = platform.current_user_id());
create policy own_delete on hr.staff_publications as restrictive for delete using (user_id = platform.current_user_id());
grant select, insert, delete on hr.staff_publications to erp_app;

create table att.leave_requests (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  student_id uuid not null,
  kind text not null check (kind in ('leave','on_duty')),
  from_date date not null,
  to_date date not null,
  reason text not null check (length(reason) between 3 and 300),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null references platform.users(id),
  decided_by uuid references platform.users(id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 300),
  created_at timestamptz not null default now(),
  check (to_date >= from_date and to_date - from_date <= 30),
  foreign key (college_id, student_id) references sis.students(college_id, id)
);
create index on att.leave_requests (college_id, status, from_date);
create index on att.leave_requests (student_id, from_date, to_date);
alter table att.leave_requests enable row level security;
alter table att.leave_requests force row level security;
create policy tenant_isolation on att.leave_requests using (college_id = platform.current_college()) with check (college_id = platform.current_college());
create policy staff_scope on att.leave_requests as restrictive using ((select platform.scope_all()) or student_id = any(coalesce((select platform.scope_student_ids()), '{}'::uuid[])));
grant select, insert, update on att.leave_requests to erp_app;

insert into platform.permissions(code, description) values ('leave.request', 'Record a leave or on-duty request for a student'), ('leave.approve', 'Approve or reject student leave and on-duty requests');
insert into platform.role_template_permissions values
  ('faculty','leave.request'),('hod','leave.request'),('principal_admin','leave.request'),('hod','leave.approve'),('principal_admin','leave.approve') on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where tp.permission_code in ('leave.request', 'leave.approve') on conflict do nothing;
