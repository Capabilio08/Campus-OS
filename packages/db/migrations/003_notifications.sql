-- 003_notifications: per-college templates, delivery queue, per-user opt-outs.

create table platform.notification_templates (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  code text not null check (code ~ '^[a-z_.]{2,60}$'),
  channel text not null check (channel in ('sms','email','whatsapp','push')),
  subject text,
  body text not null check (length(body) between 1 and 4000),
  unique (college_id, code, channel)
);

create table platform.notifications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  user_id uuid references platform.users(id),
  channel text not null check (channel in ('sms','email','whatsapp','push')),
  to_address text not null,
  template_code text not null,
  rendered_subject text,
  rendered_body text not null,
  status text not null default 'queued' check (status in ('queued','sending','sent','failed')),
  attempts int not null default 0,
  last_error text,
  scheduled_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index on platform.notifications (scheduled_at) where status in ('queued','sending');

create table platform.notification_prefs (
  college_id uuid not null references platform.colleges(id),
  user_id uuid not null references platform.users(id),
  channel text not null check (channel in ('sms','email','whatsapp','push')),
  enabled boolean not null,
  primary key (college_id, user_id, channel)
);

do $$ declare t text; begin
  foreach t in array array['notification_templates','notifications','notification_prefs'] loop
    execute format('alter table platform.%I enable row level security', t);
    execute format('alter table platform.%I force row level security', t);
    execute format($p$create policy tenant_isolation on platform.%I
      using (college_id = platform.current_college())
      with check (college_id = platform.current_college())$p$, t);
  end loop;
end $$;

grant select, insert, update, delete on platform.notification_templates, platform.notification_prefs to erp_app;
grant select, insert, update on platform.notifications to erp_app;

-- Worker entry point: which colleges to sweep (RLS hides other colleges otherwise).
create function platform.active_colleges() returns table (college_id uuid)
  language sql stable security definer set search_path = platform, pg_temp as
$$ select id from colleges where is_active $$;
revoke all on function platform.active_colleges() from public;
grant execute on function platform.active_colleges() to erp_app;

-- New permissions, granted to the administrator template and to existing administrator roles.
insert into platform.permissions(code, description) values
  ('notifications.send',            'Send notifications to students, parents and staff'),
  ('notifications.templates_write', 'Edit notification templates');
insert into platform.role_template_permissions
  select 'principal_admin', code from platform.permissions where code like 'notifications.%';
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, p.code
  from platform.roles r cross join platform.permissions p
  where r.code = 'principal_admin' and p.code like 'notifications.%'
  on conflict do nothing;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on platform.notification_templates, platform.notifications, platform.notification_prefs from anon;
    revoke all on function platform.active_colleges() from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on platform.notification_templates, platform.notifications, platform.notification_prefs from authenticated;
    revoke all on function platform.active_colleges() from authenticated;
  end if;
end $$;
