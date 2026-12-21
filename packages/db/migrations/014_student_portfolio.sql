-- 014: a student's portfolio (skills, projects, achievements, credentials) lives inside the student profile.
create table sis.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  student_id uuid not null,
  kind text not null check (kind in ('skill','project','achievement','credential')),
  title text not null check (length(title) between 2 and 120),
  detail text check (detail is null or length(detail) <= 1000),
  url text check (url is null or url ~ '^https?://'),
  issuer text check (issuer is null or length(issuer) <= 120),
  occurred_on date,
  added_by uuid references platform.users(id),
  created_at timestamptz not null default now(),
  foreign key (college_id, student_id) references sis.students(college_id, id)
);
create index on sis.portfolio_items (student_id, kind, created_at desc);
alter table sis.portfolio_items enable row level security;
alter table sis.portfolio_items force row level security;
create policy tenant_isolation on sis.portfolio_items using (college_id = platform.current_college()) with check (college_id = platform.current_college());
grant select, insert, delete on sis.portfolio_items to erp_app;
