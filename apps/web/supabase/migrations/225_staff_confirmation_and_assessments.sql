-- Staff portal: subject confirmation, module assessments and the college's learning settings.
--  - teaching_assignments gains confirmed_at (the staff member accepted the subject) and a clarification request.
--  - staff_settings: per college, the pass mark (default 80) and an optional cap on attempts per module.
--  - staff_module_assessments: the questions for a learning-path module, generated once from the module and shared by everyone who teaches the course.
--    The questions carry their correct answers, so this table is server-only.
--  - staff_module_attempts: every attempt, kept for the record (score, percentage, pass or fail, attempt number).
-- Server-only like 219: RLS on, no policies, no grants to anon or authenticated.

alter table public.teaching_assignments
  add column if not exists confirmed_at timestamptz,
  add column if not exists clarification_note text check (clarification_note is null or char_length(clarification_note) <= 500),
  add column if not exists clarification_at timestamptz;

create table if not exists public.staff_settings (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  pass_percent smallint not null default 80 check (pass_percent between 50 and 100),
  max_attempts smallint check (max_attempts is null or max_attempts between 1 and 20),
  updated_by_membership_id uuid references public.institution_memberships(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_module_assessments (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null unique references public.course_units(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 4 and 30),
  model text,
  created_at timestamptz not null default now()
);

create table if not exists public.staff_module_attempts (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  unit_id uuid not null references public.course_units(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  assessment_id uuid not null references public.staff_module_assessments(id) on delete cascade,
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
  unique (membership_id, unit_id, attempt_no)
);
-- one open attempt per person per module
create unique index if not exists staff_module_attempts_one_open on public.staff_module_attempts (membership_id, unit_id) where status = 'in_progress';
create index if not exists staff_module_attempts_by_member on public.staff_module_attempts (membership_id, unit_id, started_at desc);
create index if not exists staff_module_attempts_by_institution on public.staff_module_attempts (institution_id, submitted_at desc);

alter table public.staff_settings enable row level security;
alter table public.staff_module_assessments enable row level security;
alter table public.staff_module_attempts enable row level security;
revoke all on public.staff_settings, public.staff_module_assessments, public.staff_module_attempts from anon, authenticated;
