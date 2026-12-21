-- 008: documents. Metadata lives here; file bytes live in the configured file store (never in this database).

create schema docs;
grant usage on schema docs to erp_app;

create table docs.document_types (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  code text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  label text not null check (length(label) between 2 and 120),
  applies_to text not null check (applies_to in ('application','student')),
  required boolean not null default false,
  unique (college_id, code, applies_to),
  unique (college_id, id)
);

create table docs.documents (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  entity_type text not null check (entity_type in ('application','student')),
  entity_id uuid not null,
  type_code text not null,
  version int not null check (version > 0),
  is_current boolean not null default true,
  original_name text not null check (length(original_name) between 1 and 200),
  mime text not null check (mime in ('application/pdf','image/jpeg','image/png')),
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 5242880),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_key text not null,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  review_note text,
  reviewed_by uuid references platform.users(id),
  reviewed_at timestamptz,
  uploaded_by uuid references platform.users(id),
  created_at timestamptz not null default now(),
  unique (college_id, id),
  unique (entity_type, entity_id, type_code, version)
);
create index on docs.documents (college_id, status) where is_current;
create index on docs.documents (entity_type, entity_id) where is_current;

create table docs.document_events (
  id bigint generated always as identity primary key,
  college_id uuid not null,
  document_id uuid not null,
  kind text not null check (kind in ('uploaded','verified','rejected','downloaded')),
  actor_id uuid references platform.users(id),
  note text,
  created_at timestamptz not null default now(),
  foreign key (college_id, document_id) references docs.documents(college_id, id)
);
create trigger document_events_immutable before update or delete on docs.document_events
  for each row execute function platform.deny_mutation();

do $$ declare t text; begin
  foreach t in array array['docs.document_types','docs.documents','docs.document_events'] loop
    execute format('alter table %s enable row level security', t);
    execute format('alter table %s force row level security', t);
    execute format($p$create policy tenant_isolation on %s
      using (college_id = platform.current_college())
      with check (college_id = platform.current_college())$p$, t);
  end loop;
end $$;

grant select, insert, update on docs.document_types to erp_app;
grant select, insert on docs.documents, docs.document_events to erp_app;
grant update (is_current, status, review_note, reviewed_by, reviewed_at) on docs.documents to erp_app;
grant usage on all sequences in schema docs to erp_app;

-- Default document types for a new college (colleges can change them later).
create function platform.seed_document_types(p_college uuid) returns void
language sql security definer set search_path = docs, pg_temp as $$
  insert into docs.document_types(college_id, code, label, applies_to, required) values
    (p_college, 'photo',                 'Passport-size photograph',      'application', true),
    (p_college, 'marksheet_10',          'Class 10 marksheet',            'application', true),
    (p_college, 'id_proof',              'Government ID proof',           'application', true),
    (p_college, 'marksheet_12',          'Class 12 marksheet',            'application', false),
    (p_college, 'transfer_certificate',  'Transfer certificate',          'application', false),
    (p_college, 'category_certificate',  'Category or caste certificate', 'application', false)
  on conflict do nothing
$$;
revoke all on function platform.seed_document_types(uuid) from public;

select platform.seed_document_types(id) from platform.colleges;

-- New colleges get the defaults at bootstrap.
create or replace function platform.bootstrap_college(
  p_tenant_name text, p_code text, p_name text,
  p_admin_id uuid, p_admin_email text, p_admin_name text
) returns uuid
language plpgsql security definer set search_path = platform, pg_temp as $$
declare t uuid; c uuid; admin_role uuid;
begin
  insert into tenants(name) values (p_tenant_name) returning id into t;
  insert into colleges(tenant_id, code, name) values (t, p_code, p_name) returning id into c;
  insert into roles(college_id, code, name) select c, code, name from role_templates;
  insert into role_permissions(college_id, role_id, permission_code)
    select c, r.id, tp.permission_code
    from role_template_permissions tp
    join roles r on r.college_id = c and r.code = tp.template_code;
  insert into users(id, email, full_name) values (p_admin_id, p_admin_email, p_admin_name)
    on conflict (id) do nothing;
  select id into admin_role from roles where college_id = c and code = 'principal_admin';
  insert into memberships(college_id, user_id, role_id) values (c, p_admin_id, admin_role);
  insert into audit_log(college_id, actor_id, action, entity, entity_id)
    values (c, p_admin_id, 'bootstrap', 'college', c::text);
  perform platform.seed_document_types(c);
  return c;
end $$;

-- Permissions
insert into platform.permissions(code, description) values
  ('documents.read',   'View documents and their review status'),
  ('documents.upload', 'Upload documents'),
  ('documents.verify', 'Verify or reject documents'),
  ('documents.manage', 'Change which documents are required');
insert into platform.role_template_permissions
  select 'principal_admin', code from platform.permissions where code like 'documents.%';
insert into platform.role_template_permissions values
  ('registrar','documents.read'),('registrar','documents.upload'),('registrar','documents.verify'),
  ('hod','documents.read'),('faculty','documents.read');
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code
  from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
  where tp.permission_code like 'documents.%'
  on conflict do nothing;

do $$ declare r text; begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on schema docs from %I', r);
      execute format('revoke all on all tables in schema docs from %I', r);
      execute format('revoke all on function platform.seed_document_types(uuid) from %I', r);
    end if;
  end loop;
end $$;
