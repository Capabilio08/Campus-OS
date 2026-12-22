-- Staff portal, slice 2: teaching kits and the learning path.
--  - staff_topic_kits: one generated teaching kit per syllabus topic (notes, lesson, slides, plan, exam questions). Shared by every
--    staff member who teaches the course, so a topic is generated once.
--  - staff_topic_progress: which kit topics a staff member has prepared.
--  - staff_unit_modules: one generated learning-path module per syllabus unit, written for faculty who already hold advanced degrees
--    (concepts simplified, older textbook versus current practice, what is new, how to teach it, a task, a self-check).
--  - staff_unit_module_progress: which modules a staff member has finished.
-- Server-only like 219: RLS on, no policies, no grants to anon or authenticated.

create table if not exists public.staff_topic_kits (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null unique references public.unit_topics(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  unit_id uuid not null references public.course_units(id) on delete cascade,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  model text,
  created_at timestamptz not null default now()
);
create index if not exists staff_topic_kits_by_course on public.staff_topic_kits (course_id);

create table if not exists public.staff_topic_progress (
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  topic_id uuid not null references public.unit_topics(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (membership_id, topic_id)
);

create table if not exists public.staff_unit_modules (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null unique references public.course_units(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  model text,
  created_at timestamptz not null default now()
);
create index if not exists staff_unit_modules_by_course on public.staff_unit_modules (course_id);

create table if not exists public.staff_unit_module_progress (
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  unit_id uuid not null references public.course_units(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (membership_id, unit_id)
);

alter table public.staff_topic_kits enable row level security;
alter table public.staff_topic_progress enable row level security;
alter table public.staff_unit_modules enable row level security;
alter table public.staff_unit_module_progress enable row level security;
revoke all on public.staff_topic_kits, public.staff_topic_progress, public.staff_unit_modules, public.staff_unit_module_progress from anon, authenticated;
