-- Staff portal, slice 1: a HOD assigns a published-curriculum course to a staff member, and Capabilio tests that
-- staff member on the course's units (a diagnostic), so we know what they already know.
--  - teaching_assignments: who teaches which course, to which study year and section, in which academic year.
--  - staff_question_bank: questions Capabilio generated per course unit. Shared by every staff member of the course.
--  - staff_diagnostics: one attempt. question_ids are fixed at start; answers fill in; scoring happens on the server.
--  - staff_seen_questions: every question a person has been shown, so no later assessment repeats one.
-- Server-only like 033/048: RLS on, no policies, no grants to anon or authenticated.

create table if not exists public.teaching_assignments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  academic_year text not null check (academic_year ~ '^[0-9]{4}-[0-9]{2}$'),
  study_year smallint not null check (study_year between 1 and 6),
  section text not null default '' check (char_length(section) <= 10),
  assigned_by_membership_id uuid references public.institution_memberships(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'ended')),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (membership_id, course_id, academic_year, study_year, section)
);
create index if not exists teaching_assignments_by_member on public.teaching_assignments (membership_id) where status = 'active';
create index if not exists teaching_assignments_by_institution on public.teaching_assignments (institution_id, status);

create table if not exists public.staff_question_bank (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  unit_id uuid references public.course_units(id) on delete set null,
  stem text not null check (char_length(btrim(stem)) between 10 and 1200),
  stem_hash text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  correct_key text not null check (char_length(correct_key) between 1 and 4),
  difficulty smallint not null default 2 check (difficulty between 1 and 3),
  model text,
  created_at timestamptz not null default now(),
  unique (course_id, stem_hash)
);
create index if not exists staff_question_bank_by_course on public.staff_question_bank (course_id, unit_id);

create table if not exists public.staff_diagnostics (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  assignment_id uuid not null references public.teaching_assignments(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  question_ids uuid[] not null,
  answers jsonb not null default '{}'::jsonb,
  score numeric(5, 2) check (score is null or score between 0 and 100),
  level text check (level is null or level in ('foundation', 'developing', 'proficient', 'expert')),
  unit_scores jsonb,
  started_at timestamptz not null default now(),
  submitted_at timestamptz
);
-- one open attempt per assignment
create unique index if not exists staff_diagnostics_one_open on public.staff_diagnostics (assignment_id) where status = 'in_progress';
create index if not exists staff_diagnostics_by_member on public.staff_diagnostics (membership_id, submitted_at desc);

create table if not exists public.staff_seen_questions (
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  question_id uuid not null references public.staff_question_bank(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (membership_id, question_id)
);

alter table public.teaching_assignments enable row level security;
alter table public.staff_question_bank enable row level security;
alter table public.staff_diagnostics enable row level security;
alter table public.staff_seen_questions enable row level security;
revoke all on public.teaching_assignments, public.staff_question_bank, public.staff_diagnostics, public.staff_seen_questions from anon, authenticated;
