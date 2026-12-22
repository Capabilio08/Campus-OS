-- Accreditation and affiliation reports (NAAC, NBA, NIRF, university): the answers the college types in, with a link to the supporting document.
-- Figures the system already holds are read live and never stored here.
create schema if not exists accred;
create table if not exists accred.entries (
  college_id uuid not null references platform.colleges(id) on delete cascade,
  framework text not null check (framework in ('profile','naac','nba','nirf','university')),
  key text not null check (length(key) between 1 and 80),
  value text check (value is null or length(value) <= 4000),
  evidence_url text check (evidence_url is null or (length(evidence_url) <= 400 and evidence_url ~* '^https://[^\s]+$')),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (college_id, framework, key)
);
