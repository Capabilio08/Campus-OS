-- 001_platform_core: tenancy, RBAC, audit (hash-chained, append-only), outbox.
-- Tenant context: SELECT set_config('app.college_id', '<uuid>', true) inside a transaction.

create schema if not exists platform;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'erp_app') then
    create role erp_app nologin noinherit;  -- ops grants LOGIN + password; never BYPASSRLS
  end if;
end $$;

grant usage on schema platform to erp_app;

create function platform.current_college() returns uuid
  language sql stable as
$$ select nullif(current_setting('app.college_id', true), '')::uuid $$;

create function platform.current_user_id() returns uuid
  language sql stable as
$$ select nullif(current_setting('app.user_id', true), '')::uuid $$;

-- ---------- tenancy ----------
create table platform.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  created_at timestamptz not null default now()
);

create table platform.colleges (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references platform.tenants(id),
  code text not null unique check (code ~ '^[a-z0-9-]{2,32}$'),
  name text not null check (length(name) between 1 and 200),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- user ids equal Supabase auth.users.id (no FK: platform is standalone-testable)
create table platform.users (
  id uuid primary key,
  email text not null unique,
  full_name text not null,
  created_at timestamptz not null default now()
);

-- ---------- RBAC (all data, nothing hard-coded) ----------
create table platform.permissions (
  code text primary key check (code ~ '^[a-z_]+(\.[a-z_]+)+$'),
  description text not null
);

create table platform.roles (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  code text not null check (code ~ '^[a-z_]{2,40}$'),
  name text not null,
  unique (college_id, code),
  unique (college_id, id)
);

create table platform.role_permissions (
  college_id uuid not null,
  role_id uuid not null,
  permission_code text not null references platform.permissions(code),
  primary key (role_id, permission_code),
  foreign key (college_id, role_id) references platform.roles(college_id, id)
);

create table platform.memberships (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  user_id uuid not null references platform.users(id),
  role_id uuid not null,
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now(),
  unique (college_id, user_id, role_id),
  foreign key (college_id, role_id) references platform.roles(college_id, id)
);
create index on platform.memberships (user_id);

-- ---------- audit: append-only, hash-chained per college ----------
create table platform.audit_log (
  id bigint generated always as identity primary key,
  college_id uuid not null references platform.colleges(id),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb not null default '{}',
  prev_hash bytea,
  hash bytea not null,
  created_at timestamptz not null default now()
);
create index on platform.audit_log (college_id, id);

create function platform.audit_chain() returns trigger language plpgsql as $$
declare prev bytea;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.college_id::text, 0));
  select hash into prev from platform.audit_log
    where college_id = new.college_id order by id desc limit 1;
  new.prev_hash := prev;
  new.created_at := now();
  new.hash := sha256(
    coalesce(prev, '\x'::bytea) ||
    convert_to(concat_ws('|', new.college_id, new.actor_id, new.action, new.entity,
                         new.entity_id, new.data::text, new.created_at), 'UTF8'));
  return new;
end $$;
create trigger audit_chain before insert on platform.audit_log
  for each row execute function platform.audit_chain();

create function platform.deny_mutation() returns trigger language plpgsql as $$
begin raise exception '% on %.% is not allowed (append-only)', tg_op, tg_table_schema, tg_table_name; end $$;
create trigger audit_immutable before update or delete on platform.audit_log
  for each row execute function platform.deny_mutation();
create trigger audit_no_truncate before truncate on platform.audit_log
  for each statement execute function platform.deny_mutation();

-- ---------- outbox (integration seam for future progress portal) ----------
create table platform.outbox (
  id bigint generated always as identity primary key,
  college_id uuid not null references platform.colleges(id),
  type text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index on platform.outbox (processed_at) where processed_at is null;

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['roles','role_permissions','memberships','audit_log','outbox'] loop
    execute format('alter table platform.%I enable row level security', t);
    execute format('alter table platform.%I force row level security', t);
    execute format($p$create policy tenant_isolation on platform.%I
      using (college_id = platform.current_college())
      with check (college_id = platform.current_college())$p$, t);
  end loop;
end $$;

alter table platform.colleges enable row level security;
alter table platform.colleges force row level security;
create policy own_college on platform.colleges
  using (id = platform.current_college());

-- login-time lookup before a college is chosen (SECURITY DEFINER, narrow output)
create function platform.user_colleges(p_user uuid)
  returns table (college_id uuid, role_code text)
  language sql stable security definer set search_path = platform, pg_temp as
$$ select m.college_id, r.code from memberships m
   join roles r on r.id = m.role_id and r.college_id = m.college_id
   join colleges c on c.id = m.college_id and c.is_active
   where m.user_id = p_user and m.status = 'active' $$;
revoke all on function platform.user_colleges(uuid) from public;
grant execute on function platform.user_colleges(uuid) to erp_app;

-- ---------- grants (least privilege; audit/outbox insert-only for app) ----------
grant select on platform.permissions, platform.colleges, platform.users to erp_app;
grant select, insert, update, delete on platform.roles, platform.role_permissions, platform.memberships to erp_app;
grant select, insert on platform.audit_log to erp_app;
grant select, insert, update on platform.outbox to erp_app;
grant usage on all sequences in schema platform to erp_app;

-- Supabase hardening: platform is never reachable through the Data API.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on schema platform from anon;
    revoke all on all tables in schema platform from anon;
    revoke all on all functions in schema platform from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on schema platform from authenticated;
    revoke all on all tables in schema platform from authenticated;
    revoke all on all functions in schema platform from authenticated;
  end if;
end $$;
