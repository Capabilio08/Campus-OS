-- Staff portal: lab kits. A lab subject has experiments instead of units, so its teaching material is one kit per experiment
-- (aim, requirements, procedure, what to record, precautions, common mistakes, viva questions).
--  - staff_lab_kits: one generated kit per experiment, shared by everyone who teaches the lab.
--  - staff_lab_progress: which experiments a staff member has prepared.
-- Server-only like 219: RLS on, no policies, no grants to anon or authenticated.

create table if not exists public.staff_lab_kits (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null unique references public.lab_experiments(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  model text,
  created_at timestamptz not null default now()
);
create index if not exists staff_lab_kits_by_course on public.staff_lab_kits (course_id);

create table if not exists public.staff_lab_progress (
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  experiment_id uuid not null references public.lab_experiments(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (membership_id, experiment_id)
);

alter table public.staff_lab_kits enable row level security;
alter table public.staff_lab_progress enable row level security;
revoke all on public.staff_lab_kits, public.staff_lab_progress from anon, authenticated;
