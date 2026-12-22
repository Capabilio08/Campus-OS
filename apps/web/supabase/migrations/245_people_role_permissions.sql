-- 245_people_role_permissions.sql
-- Adds per-user permission overrides and invitation tracking for Campus OS People module.

create table if not exists platform.user_permissions (
  college_id uuid not null references platform.colleges(id) on delete cascade,
  user_id uuid not null references platform.users(id) on delete cascade,
  permission_code text not null,
  created_at timestamptz not null default now(),
  primary key (college_id, user_id, permission_code)
);

create index if not exists idx_user_permissions_college_user
  on platform.user_permissions (college_id, user_id);

create table if not exists platform.invitations (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  user_id uuid references platform.users(id) on delete set null,
  role_id uuid references platform.roles(id) on delete set null,
  email text not null,
  full_name text not null,
  phone text,
  permission_count int not null default 0,
  status text not null default 'sent' check (status in ('sent', 'accepted', 'revoked')),
  invite_link text,
  invited_by uuid,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

create index if not exists idx_platform_invitations_college
  on platform.invitations (college_id, created_at desc);
