-- Faculty assign projects and share materials to the classes they teach; students submit and are graded.
create schema if not exists teach;
create table if not exists teach.projects (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  section_id uuid not null,
  offering_id uuid,
  title text not null check (length(title) between 2 and 160),
  brief text check (brief is null or length(brief) <= 2000),
  deadline_on date,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  closed boolean not null default false
);
create index if not exists teach_projects_section on teach.projects (college_id, section_id, created_at desc);
create table if not exists teach.submissions (
  project_id uuid not null references teach.projects(id) on delete cascade,
  student_id uuid not null,
  link text check (link is null or (length(link) <= 300 and link ~* '^https?://[^\s]+$')),
  note text check (note is null or length(note) <= 1000),
  submitted_at timestamptz not null default now(),
  grade numeric check (grade is null or (grade >= 0 and grade <= 100)),
  feedback text check (feedback is null or length(feedback) <= 1000),
  graded_at timestamptz,
  primary key (project_id, student_id)
);
create table if not exists teach.materials (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  section_id uuid not null,
  offering_id uuid,
  title text not null check (length(title) between 2 and 160),
  note text check (note is null or length(note) <= 600),
  link text check (link is null or (length(link) <= 300 and link ~* '^https?://[^\s]+$')),
  file_path text check (file_path is null or length(file_path) <= 300),
  file_name text check (file_name is null or length(file_name) <= 120),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  check (link is not null or file_path is not null)
);
create index if not exists teach_materials_section on teach.materials (college_id, section_id, created_at desc);
alter table teach.projects enable row level security; alter table teach.submissions enable row level security; alter table teach.materials enable row level security;
alter table social.notifications drop constraint if exists notifications_kind_check;
alter table social.notifications add constraint notifications_kind_check check (kind in ('mention','college_tag','comment','follow','mentor','message','project','material','grade'));
