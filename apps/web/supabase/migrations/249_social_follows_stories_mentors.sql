-- Following, 24-hour stories and mentoring for a college's community.
create table if not exists social.follows (
  college_id uuid not null references platform.colleges(id) on delete cascade,
  follower_id uuid not null,
  followed_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (college_id, follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index if not exists social_follows_followed on social.follows (college_id, followed_id);

create table if not exists social.stories (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  author_id uuid not null,
  author_name text not null,
  body text not null check (length(body) between 1 and 280),
  tone text not null default 'sky' check (tone in ('sky','peach','mint','lilac','sand','ink')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  removed_at timestamptz
);
create index if not exists social_stories_live on social.stories (college_id, expires_at desc);

create table if not exists social.mentors (
  college_id uuid not null references platform.colleges(id) on delete cascade,
  user_id uuid not null,
  name text not null,
  topics text not null check (length(topics) between 2 and 160),
  about text check (about is null or length(about) <= 400),
  open boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (college_id, user_id)
);
create table if not exists social.mentor_requests (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid not null,
  student_name text not null,
  mentor_id uuid not null,
  message text not null check (length(message) between 3 and 500),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create unique index if not exists social_mentor_one_open on social.mentor_requests (college_id, student_id, mentor_id) where status = 'pending';

alter table social.follows enable row level security; alter table social.stories enable row level security;
alter table social.mentors enable row level security; alter table social.mentor_requests enable row level security;
