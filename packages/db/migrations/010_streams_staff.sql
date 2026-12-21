-- 010: degrees with streams, a minimal staff directory, and per-program admission-number counters.

-- ---------- degrees and streams ----------
-- A degree (B.Tech, Diploma, MBA...) holds many streams. A "program" row is one stream of one degree.
create table acad.degrees (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  code text not null check (code ~ '^[A-Z0-9]{2,12}$'),
  name text not null check (length(name) between 2 and 120),
  level text not null check (level in ('diploma','undergraduate','postgraduate','doctoral','certificate')),
  duration_years int not null check (duration_years between 1 and 8),
  unique (college_id, code),
  unique (college_id, id)
);
alter table acad.programs add column degree_id uuid;
alter table acad.programs add column stream text check (stream is null or length(stream) between 2 and 120);
alter table acad.programs add foreign key (college_id, degree_id) references acad.degrees(college_id, id);
grant select, insert, update on acad.degrees to erp_app;

-- ---------- admission numbers per program and year ----------
alter table sis.admission_counters add column program_id uuid;
update sis.admission_counters c set program_id =
  (select s.program_id from sis.students s where s.academic_year_id = c.academic_year_id and s.college_id = c.college_id limit 1);
delete from sis.admission_counters where program_id is null;
alter table sis.admission_counters alter column program_id set not null;
alter table sis.admission_counters drop constraint admission_counters_pkey;
alter table sis.admission_counters add primary key (college_id, academic_year_id, program_id);
alter table sis.admission_counters add foreign key (college_id, program_id) references acad.programs(college_id, id);

-- ---------- staff directory (the Staff records module grows from this) ----------
create schema hr;
grant usage on schema hr to erp_app;

create table hr.staff (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  user_id uuid not null references platform.users(id),
  employee_no text not null check (length(employee_no) between 3 and 20),
  kind text not null check (kind in ('teaching','non_teaching')),
  department_id uuid,
  designation text not null check (length(designation) between 2 and 80),
  qualification text,
  joined_on date,
  status text not null default 'active' check (status in ('active','on_leave','resigned')),
  created_at timestamptz not null default now(),
  unique (college_id, employee_no),
  unique (college_id, user_id),
  unique (college_id, id),
  foreign key (college_id, department_id) references acad.departments(college_id, id)
);
create index on hr.staff (college_id, kind, status);
alter table hr.staff enable row level security;
alter table hr.staff force row level security;
create policy tenant_isolation on hr.staff using (college_id = platform.current_college()) with check (college_id = platform.current_college());
grant select, insert, update on hr.staff to erp_app;

-- non-teaching role templates, added to every existing college too
insert into platform.role_templates(code, name) values
  ('office_staff','Office staff'), ('clerk','Clerk'), ('lab_assistant','Lab assistant'), ('librarian','Librarian');
insert into platform.roles(college_id, code, name)
  select c.id, t.code, t.name from platform.colleges c cross join platform.role_templates t
  where t.code in ('office_staff','clerk','lab_assistant','librarian')
  on conflict (college_id, code) do nothing;

insert into platform.permissions(code, description) values
  ('hr.read',   'View the staff directory'),
  ('hr.manage', 'Add and edit staff records');
insert into platform.role_template_permissions values
  ('principal_admin','hr.read'),('principal_admin','hr.manage'),('registrar','hr.read'),('hod','hr.read');
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code
  from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
  where tp.permission_code in ('hr.read','hr.manage')
  on conflict do nothing;

do $$ declare r text; begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on schema hr from %I', r);
      execute format('revoke all on all tables in schema hr from %I', r);
      execute format('revoke all on all tables in schema acad from %I', r);
    end if;
  end loop;
end $$;
