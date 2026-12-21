-- 004_workflow: configurable approval chains. Chains are versioned data; requests pin a version.

create table platform.workflow_definitions (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  code text not null check (code ~ '^[a-z_.]{2,60}$'),
  name text not null,
  version int not null check (version > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (college_id, code, version),
  unique (college_id, id)
);

create table platform.workflow_steps (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  definition_id uuid not null,
  position int not null check (position > 0),
  name text not null,
  approver_role_code text not null check (approver_role_code ~ '^[a-z_]{2,40}$'),
  sla_hours int check (sla_hours > 0),
  unique (definition_id, position),
  foreign key (college_id, definition_id) references platform.workflow_definitions(college_id, id)
);

create table platform.workflow_requests (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  definition_id uuid not null,
  subject_type text not null check (subject_type ~ '^[a-z_.]{2,60}$'),
  subject_id text not null,
  requested_by uuid not null references platform.users(id),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  current_position int not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  foreign key (college_id, definition_id) references platform.workflow_definitions(college_id, id)
);
create index on platform.workflow_requests (college_id, status);
create index on platform.workflow_requests (subject_type, subject_id);

create table platform.workflow_actions (
  id bigint generated always as identity primary key,
  college_id uuid not null,
  request_id uuid not null references platform.workflow_requests(id),
  position int not null,
  actor_id uuid not null references platform.users(id),
  action text not null check (action in ('approve','reject')),
  note text,
  created_at timestamptz not null default now()
);
create trigger workflow_actions_immutable before update or delete on platform.workflow_actions
  for each row execute function platform.deny_mutation();

do $$ declare t text; begin
  foreach t in array array['workflow_definitions','workflow_steps','workflow_requests','workflow_actions'] loop
    execute format('alter table platform.%I enable row level security', t);
    execute format('alter table platform.%I force row level security', t);
    execute format($p$create policy tenant_isolation on platform.%I
      using (college_id = platform.current_college())
      with check (college_id = platform.current_college())$p$, t);
  end loop;
end $$;

grant select, insert on platform.workflow_definitions, platform.workflow_steps, platform.workflow_actions to erp_app;
grant update (is_active) on platform.workflow_definitions to erp_app;
grant select, insert, update on platform.workflow_requests to erp_app;

insert into platform.permissions(code, description) values
  ('workflow.manage', 'Define and change approval chains');
insert into platform.role_template_permissions values ('principal_admin', 'workflow.manage');
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, 'workflow.manage' from platform.roles r where r.code = 'principal_admin'
  on conflict do nothing;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on platform.workflow_definitions, platform.workflow_steps, platform.workflow_requests, platform.workflow_actions from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on platform.workflow_definitions, platform.workflow_steps, platform.workflow_requests, platform.workflow_actions from authenticated;
  end if;
end $$;
