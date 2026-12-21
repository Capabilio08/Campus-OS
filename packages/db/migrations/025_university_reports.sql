-- 025: annual reports and returns to the affiliating university and to regulators (NAAC, AICTE, ...).
-- The report formats live in code (versioned with the app). The database keeps each college's filings: who prepared what, for which year, and what was sent.
create schema if not exists reports;
grant usage on schema reports to erp_app;

create table reports.filings (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  template_code text not null check (template_code ~ '^[a-z0-9-]{3,40}$'),
  period text not null check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  status text not null default 'draft' check (status in ('draft','in_review','approved','submitted')),
  due_on date,
  reference_no text check (reference_no is null or length(reference_no) <= 80),
  submitted_on date,
  snapshot jsonb,
  prepared_by uuid not null references platform.users(id),
  decided_by uuid references platform.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (college_id, template_code, period),
  unique (college_id, id)
);
create index on reports.filings (college_id, status, due_on);

-- what a person typed in for fields CapOS cannot work out by itself
create table reports.entries (
  college_id uuid not null,
  filing_id uuid not null,
  field_key text not null check (field_key ~ '^[a-z0-9._-]{1,60}$'),
  value jsonb not null,
  updated_by uuid not null references platform.users(id),
  updated_at timestamptz not null default now(),
  primary key (filing_id, field_key),
  foreign key (college_id, filing_id) references reports.filings(college_id, id) on delete cascade
);

create table reports.events (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  filing_id uuid not null,
  actor uuid not null references platform.users(id),
  action text not null check (action in ('created','saved','sent_for_review','approved','returned','submitted','reopened')),
  note text check (note is null or length(note) <= 300),
  at timestamptz not null default now(),
  foreign key (college_id, filing_id) references reports.filings(college_id, id) on delete cascade
);
create index on reports.events (filing_id, at);

do $$ declare t text; begin
  foreach t in array array['filings','entries','events'] loop
    execute format('alter table reports.%I enable row level security', t);
    execute format('alter table reports.%I force row level security', t);
    execute format('create policy tenant_isolation on reports.%I using (college_id = platform.current_college()) with check (college_id = platform.current_college())', t);
  end loop;
end $$;
grant select, insert, update on reports.filings to erp_app;
grant select, insert, update, delete on reports.entries to erp_app;
grant select, insert on reports.events to erp_app;

insert into platform.permissions(code, description) values
  ('reports.read', 'See university and accreditation reports'),
  ('reports.manage', 'Prepare university and accreditation reports'),
  ('reports.approve', 'Approve a report and mark it as submitted');
insert into platform.role_template_permissions values
  ('principal_admin','reports.read'),('principal_admin','reports.manage'),('principal_admin','reports.approve'),
  ('registrar','reports.read'),('registrar','reports.manage'),('hod','reports.read') on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where tp.permission_code like 'reports.%' on conflict do nothing;
