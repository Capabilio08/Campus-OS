-- 011: the data behind a student's full profile: results, fees, attendance, hostel/transport, performance, remarks.
-- Results, fees and attendance tables are filled by their own modules later; the profile reads them today.

create schema exam; create schema fin; create schema att; create schema campus; create schema perf;
grant usage on schema exam, fin, att, campus, perf to erp_app;

-- ---------- examinations ----------
create table exam.course_results (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  student_id uuid not null,
  course_id uuid not null,
  academic_year_id uuid not null,
  semester int not null check (semester between 1 and 12),
  mid1 numeric(5,1) check (mid1 >= 0),
  mid2 numeric(5,1) check (mid2 >= 0),
  lab_internal numeric(5,1) check (lab_internal >= 0),
  internal_total numeric(5,1) check (internal_total >= 0),
  external_marks numeric(5,1) check (external_marks >= 0),
  total_marks numeric(5,1) check (total_marks >= 0),
  credits numeric(3,1) not null check (credits >= 0),
  grade text,
  grade_points numeric(3,1) check (grade_points between 0 and 10),
  status text not null check (status in ('pass','fail','absent','in_progress')),
  backlog_cleared boolean not null default false,
  unique (student_id, course_id, academic_year_id),
  foreign key (college_id, student_id) references sis.students(college_id, id),
  foreign key (college_id, course_id) references acad.courses(college_id, id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id)
);
create index on exam.course_results (student_id, semester);

create table exam.semester_results (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  student_id uuid not null,
  semester int not null check (semester between 1 and 12),
  academic_year_id uuid not null,
  sgpa numeric(4,2) not null check (sgpa between 0 and 10),
  credits_registered numeric(4,1) not null,
  credits_earned numeric(4,1) not null,
  result text not null check (result in ('pass','pass_with_backlog','fail')),
  unique (student_id, semester),
  foreign key (college_id, student_id) references sis.students(college_id, id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id)
);

-- ---------- fees ----------
create table fin.fee_ledger (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  student_id uuid not null,
  academic_year_id uuid not null,
  fee_type text not null check (fee_type in ('tuition','transport','hostel','mess','exam','lab','library','sports','fine','other')),
  description text not null check (length(description) between 2 and 160),
  amount_due numeric(10,2) not null check (amount_due >= 0),
  due_on date not null,
  amount_paid numeric(10,2) not null default 0 check (amount_paid >= 0),
  paid_on date,
  receipt_no text,
  status text not null check (status in ('paid','partial','due','waived')),
  foreign key (college_id, student_id) references sis.students(college_id, id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id)
);
create index on fin.fee_ledger (student_id, academic_year_id);

-- ---------- attendance ----------
create table att.course_attendance (
  college_id uuid not null,
  student_id uuid not null,
  course_id uuid not null,
  academic_year_id uuid not null,
  semester int not null,
  classes_held int not null check (classes_held >= 0),
  classes_attended int not null check (classes_attended >= 0),
  check (classes_attended <= classes_held),
  primary key (student_id, course_id, academic_year_id),
  foreign key (college_id, student_id) references sis.students(college_id, id),
  foreign key (college_id, course_id) references acad.courses(college_id, id)
);

-- ---------- hostel and transport ----------
create table campus.student_services (
  college_id uuid not null,
  student_id uuid primary key,
  residence text not null check (residence in ('hostel','day_scholar')),
  hostel_block text, room_no text,
  transport text not null default 'none' check (transport in ('college_bus','own_vehicle','none')),
  bus_route text, bus_stop text,
  foreign key (college_id, student_id) references sis.students(college_id, id)
);

-- ---------- Capabilio performance (sample until the Capabilio portal is connected) ----------
create table perf.capabilio_snapshots (
  college_id uuid not null,
  student_id uuid primary key,
  source text not null default 'sample' check (source in ('sample','portal')),
  overall_score int not null check (overall_score between 0 and 100),
  aptitude int not null, coding int not null, communication int not null, domain_skills int not null, problem_solving int not null,
  arena_rating int not null, challenges_solved int not null, streak_days int not null, college_percentile int not null,
  trend jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  foreign key (college_id, student_id) references sis.students(college_id, id)
);

-- ---------- remarks from staff (permanent) ----------
create table sis.student_remarks (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  student_id uuid not null,
  author_id uuid not null references platform.users(id),
  author_role text not null,
  category text not null check (category in ('academic','discipline','physical','achievement','general')),
  sentiment text not null check (sentiment in ('positive','neutral','concern')),
  body text not null check (length(body) between 3 and 1000),
  created_at timestamptz not null default now(),
  foreign key (college_id, student_id) references sis.students(college_id, id)
);
create index on sis.student_remarks (student_id, created_at desc);
create trigger student_remarks_immutable before update or delete on sis.student_remarks
  for each row execute function platform.deny_mutation();

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['exam.course_results','exam.semester_results','fin.fee_ledger','att.course_attendance',
                           'campus.student_services','perf.capabilio_snapshots','sis.student_remarks'] loop
    execute format('alter table %s enable row level security', t);
    execute format('alter table %s force row level security', t);
    execute format($p$create policy tenant_isolation on %s
      using (college_id = platform.current_college())
      with check (college_id = platform.current_college())$p$, t);
  end loop;
end $$;
grant select, insert, update on exam.course_results, exam.semester_results, fin.fee_ledger, att.course_attendance,
  campus.student_services, perf.capabilio_snapshots to erp_app;
grant select, insert on sis.student_remarks to erp_app;

-- ---------- roles, permissions, profile photo type ----------
insert into platform.role_templates(code, name) values ('pe_coordinator', 'Physical activity coordinator');
insert into platform.roles(college_id, code, name)
  select c.id, 'pe_coordinator', 'Physical activity coordinator' from platform.colleges c on conflict (college_id, code) do nothing;

insert into platform.permissions(code, description) values
  ('fees.read',        'View a student''s fee history and dues'),
  ('students.remark',  'Write remarks on a student');
insert into platform.role_template_permissions values
  ('principal_admin','fees.read'),('registrar','fees.read'),('accountant','fees.read'),
  ('principal_admin','students.remark'),('registrar','students.remark'),('hod','students.remark'),('faculty','students.remark'),('pe_coordinator','students.remark'),
  ('accountant','students.read'),('pe_coordinator','students.read'),('registrar','documents.upload')
  on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code
  from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
  where tp.permission_code in ('fees.read','students.remark','students.read')
  on conflict do nothing;

create or replace function platform.seed_document_types(p_college uuid) returns void
language sql security definer set search_path = docs, pg_temp as $$
  insert into docs.document_types(college_id, code, label, applies_to, required) values
    (p_college, 'photo',                 'Passport-size photograph',      'application', true),
    (p_college, 'marksheet_10',          'Class 10 marksheet',            'application', true),
    (p_college, 'id_proof',              'Government ID proof',           'application', true),
    (p_college, 'marksheet_12',          'Class 12 marksheet',            'application', false),
    (p_college, 'transfer_certificate',  'Transfer certificate',          'application', false),
    (p_college, 'category_certificate',  'Category or caste certificate', 'application', false),
    (p_college, 'profile_photo',         'Profile photograph',            'student',     false)
  on conflict do nothing
$$;
select platform.seed_document_types(id) from platform.colleges;

do $$ declare r text; begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema exam from %I', r);
      execute format('revoke all on all tables in schema fin from %I', r);
      execute format('revoke all on all tables in schema att from %I', r);
      execute format('revoke all on all tables in schema campus from %I', r);
      execute format('revoke all on all tables in schema perf from %I', r);
      execute format('revoke all on all tables in schema sis from %I', r);
    end if;
  end loop;
end $$;
