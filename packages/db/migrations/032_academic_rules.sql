-- 032: the calculation rules a university sets (attendance minimum, how internal marks combine, pass marks, the grade scale, SGPA, CGPA and percentage).
-- A rule set applies to the whole college, to one degree, or to one program (the most specific wins). Each rule set has versions:
-- a head of department or registrar saves a draft, and someone with publish rights makes it the version in force. Old versions are kept.

create table acad.rule_sets (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  name text not null check (length(name) between 2 and 80),
  degree_id uuid,
  program_id uuid,
  note text check (note is null or length(note) <= 300),
  created_by uuid references platform.users(id),
  created_at timestamptz not null default now(),
  unique (college_id, id),
  check (not (degree_id is not null and program_id is not null)),
  foreign key (college_id, degree_id) references acad.degrees(college_id, id),
  foreign key (college_id, program_id) references acad.programs(college_id, id)
);
create unique index rule_sets_name on acad.rule_sets (college_id, lower(name));
create unique index rule_sets_scope on acad.rule_sets (college_id, coalesce(degree_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(program_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table acad.rule_versions (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  rule_set_id uuid not null,
  version int not null,
  status text not null check (status in ('draft', 'published', 'retired')),
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  note text check (note is null or length(note) <= 300),
  created_by uuid references platform.users(id),
  created_at timestamptz not null default now(),
  published_by uuid references platform.users(id),
  published_at timestamptz,
  unique (rule_set_id, version),
  foreign key (college_id, rule_set_id) references acad.rule_sets(college_id, id) on delete cascade
);
create unique index rule_versions_one_published on acad.rule_versions (rule_set_id) where status = 'published';
create unique index rule_versions_one_draft on acad.rule_versions (rule_set_id) where status = 'draft';

do $$ declare t text; begin
  foreach t in array array['rule_sets', 'rule_versions'] loop
    execute format('alter table acad.%I enable row level security', t);
    execute format('alter table acad.%I force row level security', t);
    execute format('create policy tenant_isolation on acad.%I using (college_id = platform.current_college()) with check (college_id = platform.current_college())', t);
  end loop;
end $$;
grant select, insert, update, delete on acad.rule_sets to erp_app;
grant select, insert, update, delete on acad.rule_versions to erp_app;

-- every time results are recalculated under a rule version, kept as a record of who did it and what changed
create table acad.rule_recalcs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  program_id uuid not null,
  academic_year_id uuid not null,
  rule_version_id uuid references acad.rule_versions(id) on delete set null,
  courses_changed int not null, semesters_changed int not null,
  applied_by uuid not null references platform.users(id),
  at timestamptz not null default now(),
  foreign key (college_id, program_id) references acad.programs(college_id, id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id)
);
alter table acad.rule_recalcs enable row level security;
alter table acad.rule_recalcs force row level security;
create policy tenant_isolation on acad.rule_recalcs using (college_id = platform.current_college()) with check (college_id = platform.current_college());
grant select, insert on acad.rule_recalcs to erp_app;

-- the version in force for a program: its own rule set, else its degree's, else the college-wide one. Null means "use the built-in defaults".
create function acad.rules_for(p_program uuid) returns jsonb language sql stable as $$
  select v.config from acad.rule_versions v join acad.rule_sets rs on rs.id = v.rule_set_id
   where v.status = 'published'
     and (rs.program_id = p_program
          or (rs.program_id is null and rs.degree_id is not null and rs.degree_id = (select degree_id from acad.programs where id = p_program))
          or (rs.program_id is null and rs.degree_id is null))
   order by (rs.program_id is not null) desc, (rs.degree_id is not null) desc limit 1;
$$;
create function acad.attendance_min(p_program uuid) returns numeric language sql stable as $$
  select coalesce((acad.rules_for(p_program)->'attendance'->>'minimumPercent')::numeric, 75);
$$;
grant execute on function acad.rules_for(uuid), acad.attendance_min(uuid) to erp_app;

insert into platform.permissions(code, description) values
  ('rules.manage', 'Draft grading, marks and attendance rules (heads of department: for their own programs)'),
  ('rules.publish', 'Publish rules so they take effect, and recalculate results with them');
insert into platform.role_template_permissions values
  ('principal_admin','rules.manage'),('principal_admin','rules.publish'),('registrar','rules.manage'),('registrar','rules.publish'),('hod','rules.manage') on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where tp.permission_code in ('rules.manage', 'rules.publish') on conflict do nothing;
