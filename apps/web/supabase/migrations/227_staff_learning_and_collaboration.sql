-- Staff portal: branch learning tracks, active learning time, and collaboration among staff.
--  - staff_track_modules / staff_track_assessments: generated once per curated track module (lib/staff/tracks.ts) and shared.
--  - staff_track_attempts: every assessment attempt on a track module, kept for the learning record.
--  - staff_activity: minutes of ACTIVE learning per day (a learning page open, visible and in use). Not login times.
--  - staff_posts: an idea or project looking for collaborators, shared notes, or a session a colleague can join.
--  - staff_post_joins: who is interested in an idea or has joined a session.
--  - staff_peer_requests: one staff member asks a colleague to mentor them.
-- Server-only like 219: RLS on, no policies, no grants to anon or authenticated.

create table if not exists public.staff_track_modules (
  module_key text primary key check (char_length(module_key) between 3 and 60),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  model text,
  created_at timestamptz not null default now()
);

create table if not exists public.staff_track_assessments (
  module_key text primary key references public.staff_track_modules(module_key) on delete cascade,
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 4 and 30),
  created_at timestamptz not null default now()
);

create table if not exists public.staff_track_attempts (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  module_key text not null,
  question_ids jsonb not null,
  answers jsonb not null default '{}'::jsonb,
  attempt_no smallint not null check (attempt_no >= 1),
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  correct smallint,
  total smallint,
  percentage numeric(5, 2) check (percentage is null or percentage between 0 and 100),
  pass_percent smallint,
  passed boolean,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  unique (membership_id, module_key, attempt_no)
);
create unique index if not exists staff_track_attempts_one_open on public.staff_track_attempts (membership_id, module_key) where status = 'in_progress';
create index if not exists staff_track_attempts_by_member on public.staff_track_attempts (membership_id, submitted_at desc);

create table if not exists public.staff_activity (
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  day date not null,
  minutes smallint not null default 0 check (minutes between 0 and 1440),
  last_ping_at timestamptz not null default now(),
  primary key (membership_id, day)
);

create table if not exists public.staff_posts (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  kind text not null check (kind in ('idea', 'note', 'session')),
  title text not null check (char_length(btrim(title)) between 3 and 140),
  body text not null check (char_length(btrim(body)) between 20 and 2000),
  stage text check (stage is null or stage in ('idea', 'prototype', 'running')),
  link text check (link is null or (link ~ '^https://' and char_length(link) <= 500)),
  session_at timestamptz,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by_membership_id uuid references public.institution_memberships(id) on delete set null
);
create index if not exists staff_posts_by_college on public.staff_posts (institution_id, kind, created_at desc) where removed_at is null;

create table if not exists public.staff_post_joins (
  post_id uuid not null references public.staff_posts(id) on delete cascade,
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, membership_id)
);

create table if not exists public.staff_peer_requests (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  from_membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  to_membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  topic text not null check (char_length(btrim(topic)) between 3 and 140),
  message text not null check (char_length(btrim(message)) between 10 and 600),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'closed')),
  reply text check (reply is null or char_length(reply) <= 300),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (from_membership_id <> to_membership_id)
);
create unique index if not exists staff_peer_one_pending on public.staff_peer_requests (from_membership_id, to_membership_id) where status = 'pending';

alter table public.staff_track_modules enable row level security;
alter table public.staff_track_assessments enable row level security;
alter table public.staff_track_attempts enable row level security;
alter table public.staff_activity enable row level security;
alter table public.staff_posts enable row level security;
alter table public.staff_post_joins enable row level security;
alter table public.staff_peer_requests enable row level security;
revoke all on public.staff_track_modules, public.staff_track_assessments, public.staff_track_attempts, public.staff_activity, public.staff_posts, public.staff_post_joins, public.staff_peer_requests from anon, authenticated;
