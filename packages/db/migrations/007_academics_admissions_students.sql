-- 007: programs and academic years (acad), admissions (adm), student records (sis).
-- Phone numbers are stored encrypted by the API (*_enc) with a keyed blind index (*_bidx) for lookup.

create schema acad; create schema adm; create schema sis;
grant usage on schema acad, adm, sis to erp_app;

-- ---------- acad ----------
create table acad.academic_years (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  label text not null check (label ~ '^[0-9]{4}-[0-9]{2}$'),
  starts_on date not null,
  ends_on date not null check (ends_on > starts_on),
  unique (college_id, label),
  unique (college_id, id)
);
create table acad.programs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  code text not null check (code ~ '^[A-Z0-9]{2,12}$'),
  name text not null check (length(name) between 2 and 160),
  duration_years int not null check (duration_years between 1 and 8),
  unique (college_id, code),
  unique (college_id, id)
);

-- ---------- adm ----------
create table adm.seat_matrix (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  program_id uuid not null,
  academic_year_id uuid not null,
  category text not null check (category ~ '^[A-Z0-9_-]{2,20}$'),
  seats int not null check (seats >= 0),
  unique (program_id, academic_year_id, category),
  foreign key (college_id, program_id) references acad.programs(college_id, id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id)
);
create table adm.application_counters (
  college_id uuid not null references platform.colleges(id),
  academic_year_id uuid not null,
  last_no int not null default 0,
  primary key (college_id, academic_year_id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id)
);
create table adm.applications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  academic_year_id uuid not null,
  program_id uuid not null,
  application_no text not null,
  applicant_name text not null check (length(applicant_name) between 1 and 160),
  email text,
  phone_enc text,
  phone_bidx text,
  dob date,
  gender text check (gender in ('female','male','other')),
  category text not null default 'OPEN' check (category ~ '^[A-Z0-9_-]{2,20}$'),
  score numeric(7,2) check (score >= 0),
  merit_rank int,
  status text not null default 'submitted' check (status in
    ('submitted','verified','rejected','offered','waitlisted','accepted','declined','enrolled','withdrawn')),
  allotted_category text,
  guardian_name text,
  guardian_phone_enc text,
  created_by uuid references platform.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (college_id, application_no),
  unique (college_id, id),
  foreign key (college_id, program_id) references acad.programs(college_id, id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id)
);
create unique index applications_one_per_phone on adm.applications (program_id, academic_year_id, phone_bidx)
  where phone_bidx is not null and status <> 'withdrawn';
create index on adm.applications (college_id, status);
create index on adm.applications (program_id, academic_year_id, merit_rank);

create table adm.application_events (
  id bigint generated always as identity primary key,
  college_id uuid not null,
  application_id uuid not null,
  from_status text,
  to_status text not null,
  actor_id uuid references platform.users(id),
  note text,
  created_at timestamptz not null default now(),
  foreign key (college_id, application_id) references adm.applications(college_id, id)
);
create trigger application_events_immutable before update or delete on adm.application_events
  for each row execute function platform.deny_mutation();

-- ---------- sis ----------
create table sis.admission_counters (
  college_id uuid not null,
  academic_year_id uuid not null,
  last_no int not null default 0,
  primary key (college_id, academic_year_id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id)
);
create table sis.students (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  admission_no text not null,
  full_name text not null,
  email text,
  phone_enc text,
  phone_bidx text,
  dob date,
  gender text check (gender in ('female','male','other')),
  category text not null default 'OPEN',
  program_id uuid not null,
  academic_year_id uuid not null,
  status text not null default 'active' check (status in ('active','graduated','withdrawn','suspended')),
  application_id uuid,
  created_at timestamptz not null default now(),
  unique (college_id, admission_no),
  unique (college_id, id),
  unique (application_id),
  foreign key (college_id, program_id) references acad.programs(college_id, id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id),
  foreign key (college_id, application_id) references adm.applications(college_id, id)
);
create index on sis.students (college_id, status);
create index on sis.students (college_id, phone_bidx);
create table sis.guardians (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  student_id uuid not null,
  name text not null,
  relation text not null,
  phone_enc text,
  email text,
  foreign key (college_id, student_id) references sis.students(college_id, id)
);
create table sis.student_events (
  id bigint generated always as identity primary key,
  college_id uuid not null,
  student_id uuid not null,
  kind text not null,
  actor_id uuid references platform.users(id),
  note text,
  created_at timestamptz not null default now(),
  foreign key (college_id, student_id) references sis.students(college_id, id)
);
create trigger student_events_immutable before update or delete on sis.student_events
  for each row execute function platform.deny_mutation();

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array[
    'acad.academic_years','acad.programs','adm.seat_matrix','adm.application_counters','adm.applications',
    'adm.application_events','sis.admission_counters','sis.students','sis.guardians','sis.student_events'] loop
    execute format('alter table %s enable row level security', t);
    execute format('alter table %s force row level security', t);
    execute format($p$create policy tenant_isolation on %s
      using (college_id = platform.current_college())
      with check (college_id = platform.current_college())$p$, t);
  end loop;
end $$;

grant select, insert, update on acad.academic_years, acad.programs, adm.seat_matrix,
  adm.application_counters, adm.applications, sis.admission_counters, sis.students, sis.guardians to erp_app;
grant select, insert on adm.application_events, sis.student_events to erp_app;
grant usage on all sequences in schema adm, sis to erp_app;

-- ---------- permissions ----------
insert into platform.permissions(code, description) values
  ('acad.manage',       'Set up programs, academic years and seats'),
  ('admissions.read',   'View applications'),
  ('admissions.manage', 'Enter applications, verify, rank, allot seats and enrol'),
  ('students.read',     'View student records'),
  ('students.manage',   'Edit student records');
insert into platform.role_template_permissions
  select 'principal_admin', code from platform.permissions
   where code in ('acad.manage','admissions.read','admissions.manage','students.read','students.manage');
insert into platform.role_template_permissions values
  ('registrar','acad.manage'),('registrar','admissions.read'),('registrar','admissions.manage'),
  ('registrar','students.read'),('registrar','students.manage'),
  ('hod','students.read'),('faculty','students.read');
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code
  from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
  where tp.permission_code in ('acad.manage','admissions.read','admissions.manage','students.read','students.manage')
  on conflict do nothing;

do $$ declare s text; r text; begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      foreach s in array array['acad','adm','sis'] loop
        execute format('revoke all on schema %I from %I', s, r);
        execute format('revoke all on all tables in schema %I from %I', s, r);
      end loop;
    end if;
  end loop;
end $$;
