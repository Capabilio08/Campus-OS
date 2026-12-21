-- 002_platform_seed: permission catalogue, role templates, college bootstrap.
-- Templates and permissions are data; later modules add their own permissions and template grants.

create table platform.role_templates (
  code text primary key check (code ~ '^[a-z_]{2,40}$'),
  name text not null
);
create table platform.role_template_permissions (
  template_code text not null references platform.role_templates(code),
  permission_code text not null references platform.permissions(code),
  primary key (template_code, permission_code)
);

insert into platform.permissions(code, description) values
  ('platform.roles_read',    'View roles and their permissions'),
  ('platform.roles_write',   'Create and edit roles'),
  ('platform.members_read',  'View staff and student accounts'),
  ('platform.members_write', 'Invite, suspend and change roles of accounts'),
  ('platform.audit_read',    'View the audit log'),
  ('platform.settings_write','Change college settings');

insert into platform.role_templates(code, name) values
  ('principal_admin', 'Principal / Administrator'),
  ('registrar',       'Registrar'),
  ('accountant',      'Accounts'),
  ('hod',             'Head of department'),
  ('faculty',         'Faculty'),
  ('student',         'Student'),
  ('parent',          'Parent');

-- The administrator template holds every permission that exists today.
insert into platform.role_template_permissions
  select 'principal_admin', code from platform.permissions;

-- Creates tenant + college + role set + first administrator in one transaction.
-- Not granted to erp_app: run by an operator (SQL editor / service role) only.
create function platform.bootstrap_college(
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
  return c;
end $$;
revoke all on function platform.bootstrap_college(text,text,text,uuid,text,text) from public;

grant select on platform.role_templates, platform.role_template_permissions to erp_app;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on platform.role_templates, platform.role_template_permissions from anon;
    revoke all on function platform.bootstrap_college(text,text,text,uuid,text,text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on platform.role_templates, platform.role_template_permissions from authenticated;
    revoke all on function platform.bootstrap_college(text,text,text,uuid,text,text) from authenticated;
  end if;
end $$;
