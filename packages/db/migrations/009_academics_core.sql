-- 009: departments, courses, curriculum (credit system), sections, offerings and the timetable.
-- Clash rules (a section, a faculty member, a room) are unique indexes, so they hold even under concurrent saves.

create table acad.departments (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  code text not null check (code ~ '^[A-Z0-9]{2,12}$'),
  name text not null check (length(name) between 2 and 160),
  unique (college_id, code),
  unique (college_id, id)
);

alter table acad.programs add column department_id uuid;
alter table acad.programs add foreign key (college_id, department_id) references acad.departments(college_id, id);

create table acad.courses (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  code text not null check (code ~ '^[A-Z0-9-]{2,20}$'),
  title text not null check (length(title) between 2 and 200),
  department_id uuid,
  credits numeric(3,1) not null check (credits >= 0 and credits <= 30),
  lecture_hours int not null default 0 check (lecture_hours between 0 and 20),
  tutorial_hours int not null default 0 check (tutorial_hours between 0 and 20),
  practical_hours int not null default 0 check (practical_hours between 0 and 20),
  course_type text not null default 'core' check (course_type in ('core','elective','lab','project','audit')),
  unique (college_id, code),
  unique (college_id, id),
  foreign key (college_id, department_id) references acad.departments(college_id, id)
);

create table acad.curriculum_entries (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  program_id uuid not null,
  regulation text not null check (regulation ~ '^[A-Z0-9-]{2,12}$'),
  semester int not null check (semester between 1 and 12),
  course_id uuid not null,
  is_elective boolean not null default false,
  unique (program_id, regulation, course_id),
  foreign key (college_id, program_id) references acad.programs(college_id, id),
  foreign key (college_id, course_id) references acad.courses(college_id, id)
);

create table acad.sections (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  program_id uuid not null,
  academic_year_id uuid not null,
  semester int not null check (semester between 1 and 12),
  name text not null check (length(name) between 1 and 20),
  unique (program_id, academic_year_id, semester, name),
  unique (college_id, id),
  foreign key (college_id, program_id) references acad.programs(college_id, id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id)
);

create table acad.section_students (
  college_id uuid not null,
  section_id uuid not null,
  student_id uuid not null,
  academic_year_id uuid not null,
  semester int not null,
  primary key (section_id, student_id),
  unique (student_id, academic_year_id, semester),
  foreign key (college_id, section_id) references acad.sections(college_id, id),
  foreign key (college_id, student_id) references sis.students(college_id, id)
);

create table acad.offerings (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  section_id uuid not null,
  course_id uuid not null,
  faculty_id uuid not null references platform.users(id),
  unique (section_id, course_id),
  unique (college_id, id),
  unique (id, section_id, faculty_id),
  foreign key (college_id, section_id) references acad.sections(college_id, id),
  foreign key (college_id, course_id) references acad.courses(college_id, id)
);

create table acad.periods (
  college_id uuid not null references platform.colleges(id),
  period smallint not null check (period between 1 and 12),
  label text not null,
  starts_at time not null,
  ends_at time not null check (ends_at > starts_at),
  primary key (college_id, period)
);

create table acad.timetable_slots (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  offering_id uuid not null,
  section_id uuid not null,
  faculty_id uuid not null,
  academic_year_id uuid not null,
  weekday smallint not null check (weekday between 1 and 6),  -- 1 Monday .. 6 Saturday
  period smallint not null check (period between 1 and 12),
  room text check (length(room) between 1 and 40),
  foreign key (offering_id, section_id, faculty_id) references acad.offerings(id, section_id, faculty_id),
  foreign key (college_id, offering_id) references acad.offerings(college_id, id)
);
create unique index slot_section_clash on acad.timetable_slots (section_id, weekday, period);
create unique index slot_faculty_clash on acad.timetable_slots (faculty_id, academic_year_id, weekday, period);
create unique index slot_room_clash on acad.timetable_slots (college_id, academic_year_id, lower(room), weekday, period) where room is not null;

do $$ declare t text; begin
  foreach t in array array['acad.departments','acad.courses','acad.curriculum_entries','acad.sections','acad.section_students',
                           'acad.offerings','acad.periods','acad.timetable_slots'] loop
    execute format('alter table %s enable row level security', t);
    execute format('alter table %s force row level security', t);
    execute format($p$create policy tenant_isolation on %s
      using (college_id = platform.current_college())
      with check (college_id = platform.current_college())$p$, t);
  end loop;
end $$;

grant select, insert, update on acad.departments, acad.courses, acad.curriculum_entries, acad.sections, acad.offerings, acad.periods to erp_app;
grant select, insert, delete on acad.section_students, acad.timetable_slots to erp_app;
grant delete on acad.curriculum_entries to erp_app;

insert into platform.permissions(code, description) values ('acad.read', 'View courses, curriculum, sections and timetables');
insert into platform.role_template_permissions values
  ('principal_admin','acad.read'),('registrar','acad.read'),('hod','acad.read'),('faculty','acad.read'),('student','acad.read');
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, 'acad.read' from platform.roles r where r.code in ('principal_admin','registrar','hod','faculty','student')
  on conflict do nothing;

do $$ declare r text; begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema acad from %I', r);
    end if;
  end loop;
end $$;
