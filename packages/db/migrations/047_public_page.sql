-- The college's public page: settings, and the posts (news, circulars, insights, events, notices, updates) it shows.
create table if not exists campus_ops.public_page (
  college_id uuid primary key references platform.colleges(id) on delete cascade,
  is_public boolean not null default false,
  tagline text check (tagline is null or length(tagline) <= 140),
  about text check (about is null or length(about) <= 2000),
  website text check (website is null or (length(website) <= 200 and website ~* '^https?://[^\s]+$')),
  email text check (email is null or (length(email) <= 120 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone text check (phone is null or length(phone) <= 40),
  address text check (address is null or length(address) <= 200),
  established int check (established is null or established between 1800 and 2100),
  updated_at timestamptz not null default now()
);
create table if not exists campus_ops.public_posts (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  kind text not null check (kind in ('news','circular','insight','update','event','notice')),
  title text not null check (length(title) between 3 and 160),
  body text not null check (length(body) between 1 and 8000),
  important boolean not null default false,
  pinned boolean not null default false,
  event_on timestamptz,
  attachment_path text check (attachment_path is null or length(attachment_path) <= 300),
  attachment_name text check (attachment_name is null or length(attachment_name) <= 160),
  status text not null default 'published' check (status in ('draft','published')),
  published_at timestamptz,
  author_name text not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists public_posts_feed on campus_ops.public_posts (college_id, status, pinned desc, published_at desc);
alter table campus_ops.public_page enable row level security;
alter table campus_ops.public_posts enable row level security;
