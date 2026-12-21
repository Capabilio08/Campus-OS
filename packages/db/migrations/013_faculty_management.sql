-- 013: Faculty management. Contact number, daily staff attendance, class substitutions, Capabilio performance for staff,
-- and profile photographs for staff.

alter table hr.staff add column phone_enc text;

-- one row per staff member per working day
create table hr.staff_attendance (
  college_id uuid not null,
  staff_id uuid not null,
  day date not null,
  status text not null check (status in ('present','absent','on_leave','half_day')),
  note text,
  primary key (staff_id, day),
  foreign key (college_id, staff_id) references hr.staff(college_id, id)
);
create index on hr.staff_attendance (college_id, day, status);

-- a class taken by someone other than the timetabled teacher, on one date
create table acad.substitutions (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  on_date date not null,
  period smallint not null check (period between 1 and 12),
  offering_id uuid not null,
  section_id uuid not null,
  original_faculty_id uuid not null references platform.users(id),
  substitute_faculty_id uuid not null references platform.users(id),
  reason text,
  created_by uuid references platform.users(id),
  created_at timestamptz not null default now(),
  check (original_faculty_id <> substitute_faculty_id),
  unique (substitute_faculty_id, on_date, period),
  unique (section_id, on_date, period),
  foreign key (college_id, offering_id) references acad.offerings(college_id, id)
);
create index on acad.substitutions (original_faculty_id, on_date);

-- Capabilio performance for staff (sample until the Capabilio portal is connected)
create table perf.faculty_snapshots (
  college_id uuid not null,
  staff_id uuid primary key,
  source text not null default 'sample' check (source in ('sample','portal')),
  overall_score int not null check (overall_score between 0 and 100),
  teaching_quality int not null, student_feedback numeric(3,1) not null check (student_feedback between 0 and 5),
  mentoring int not null, research_output int not null, innovation int not null,
  courses_published int not null, sessions_conducted int not null,
  trend jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  foreign key (college_id, staff_id) references hr.staff(college_id, id)
);

do $$ declare t text; begin
  foreach t in array array['hr.staff_attendance','acad.substitutions','perf.faculty_snapshots'] loop
    execute format('alter table %s enable row level security', t);
    execute format('alter table %s force row level security', t);
    execute format($p$create policy tenant_isolation on %s
      using (college_id = platform.current_college())
      with check (college_id = platform.current_college())$p$, t);
  end loop;
end $$;
grant select, insert, update on hr.staff_attendance, acad.substitutions, perf.faculty_snapshots to erp_app;
grant update (phone_enc) on hr.staff to erp_app;

-- staff can have documents (profile photograph)
do $$ declare c record; begin
  for c in select conrelid::regclass as t, conname from pg_constraint
            where contype = 'c' and ((conrelid = 'docs.document_types'::regclass and pg_get_constraintdef(oid) like '%applies_to%')
                                  or (conrelid = 'docs.documents'::regclass and pg_get_constraintdef(oid) like '%entity_type%')) loop
    execute format('alter table %s drop constraint %I', c.t, c.conname);
  end loop;
end $$;
alter table docs.document_types add check (applies_to in ('application','student','staff'));
alter table docs.documents add check (entity_type in ('application','student','staff'));

create or replace function platform.seed_document_types(p_college uuid) returns void
language sql security definer set search_path = docs, pg_temp as $$
  insert into docs.document_types(college_id, code, label, applies_to, required) values
    (p_college, 'photo',                 'Passport-size photograph',      'application', true),
    (p_college, 'marksheet_10',          'Class 10 marksheet',            'application', true),
    (p_college, 'id_proof',              'Government ID proof',           'application', true),
    (p_college, 'marksheet_12',          'Class 12 marksheet',            'application', false),
    (p_college, 'transfer_certificate',  'Transfer certificate',          'application', false),
    (p_college, 'category_certificate',  'Category or caste certificate', 'application', false),
    (p_college, 'profile_photo',         'Profile photograph',            'student',     false),
    (p_college, 'profile_photo',         'Profile photograph',            'staff',       false)
  on conflict do nothing
$$;
select platform.seed_document_types(id) from platform.colleges;
