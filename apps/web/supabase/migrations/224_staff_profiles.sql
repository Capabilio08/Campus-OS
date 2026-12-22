-- Staff portal: the faculty profile, mentorship applications and insights.
--  - staff_profiles: what a faculty member writes about themselves (headline, about, qualifications, research interests, open to).
--  - staff_mentor_applications: a faculty member applies to mentor students; their Head of Department (or an admin) decides from the
--    applicant's experience. Only approved mentors are offered to student project groups.
--  - staff_insights: short teaching notes a faculty member shares on their profile, visible to colleagues in the same college.
--    The HOD or an admin can remove one (removed_at), the author can delete their own.
-- Server-only like 219: RLS on, no policies, no grants to anon or authenticated.

create table if not exists public.staff_profiles (
  membership_id uuid primary key references public.institution_memberships(id) on delete cascade,
  headline text check (headline is null or char_length(headline) <= 120),
  about text check (about is null or char_length(about) <= 1500),
  experience_years smallint check (experience_years is null or experience_years between 0 and 60),
  qualifications jsonb not null default '[]'::jsonb check (jsonb_typeof(qualifications) = 'array' and jsonb_array_length(qualifications) <= 6),
  research_interests text[] not null default '{}' check (cardinality(research_interests) <= 8),
  open_to text[] not null default '{}' check (cardinality(open_to) <= 6),
  pursuing text check (pursuing is null or char_length(pursuing) <= 120),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_mentor_applications (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  topics text[] not null check (cardinality(topics) between 1 and 6),
  statement text not null check (char_length(btrim(statement)) between 20 and 600),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn', 'revoked')),
  decided_by_membership_id uuid references public.institution_memberships(id) on delete set null,
  decision_note text check (decision_note is null or char_length(decision_note) <= 300),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- one open application per person
create unique index if not exists staff_mentor_one_pending on public.staff_mentor_applications (membership_id) where status = 'pending';
create index if not exists staff_mentor_by_member on public.staff_mentor_applications (membership_id, created_at desc);

create table if not exists public.staff_insights (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institution_memberships(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 140),
  body text not null check (char_length(btrim(body)) between 20 and 1200),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by_membership_id uuid references public.institution_memberships(id) on delete set null
);
create index if not exists staff_insights_by_member on public.staff_insights (membership_id, created_at desc) where removed_at is null;

alter table public.staff_profiles enable row level security;
alter table public.staff_mentor_applications enable row level security;
alter table public.staff_insights enable row level security;
revoke all on public.staff_profiles, public.staff_mentor_applications, public.staff_insights from anon, authenticated;
