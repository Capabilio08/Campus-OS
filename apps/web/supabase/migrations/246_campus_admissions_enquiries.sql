-- Admissions: enquiry register, and which documents the office has checked on each application.
create table if not exists adm.enquiries (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  program_id uuid,
  name text not null check (length(name) between 1 and 160),
  mobile text not null check (mobile ~ '^[0-9]{10}$'),
  note text check (note is null or length(note) <= 500),
  status text not null default 'new' check (status in ('new','followed_up','applied','closed')),
  created_at timestamptz not null default now()
);
create index if not exists idx_adm_enquiries_college on adm.enquiries (college_id, created_at desc);
alter table adm.enquiries enable row level security;
alter table adm.applications add column if not exists docs_checked text[] not null default '{}';
