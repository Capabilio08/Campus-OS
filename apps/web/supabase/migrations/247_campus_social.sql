-- Campus OS community: profiles, feed, groups and messages for a college's own people.
-- Keyed by the sign-in id and email, so it can later be linked to the same person's Capabilio Pulse account.
create schema if not exists social;

create table if not exists social.profiles (
  college_id uuid not null references platform.colleges(id) on delete cascade,
  user_id uuid not null,
  email text not null,
  headline text check (headline is null or length(headline) <= 120),
  bio text check (bio is null or length(bio) <= 600),
  location text check (location is null or length(location) <= 80),
  updated_at timestamptz not null default now(),
  primary key (college_id, user_id)
);
create index if not exists social_profiles_email on social.profiles (lower(email));

create table if not exists social.groups (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  name text not null check (length(name) between 2 and 80),
  kind text not null default 'club' check (kind in ('class','department','club','general')),
  about text check (about is null or length(about) <= 300),
  created_by uuid,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (college_id, name)
);
create table if not exists social.group_members (
  group_id uuid not null references social.groups(id) on delete cascade,
  user_id uuid not null,
  role text not null default 'member' check (role in ('member','admin')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists social.posts (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  group_id uuid references social.groups(id) on delete cascade,
  author_id uuid not null,
  author_name text not null,
  author_kind text not null check (author_kind in ('student','staff','college')),
  body text not null check (length(body) between 1 and 2000),
  pulse_post_id uuid,  -- set when this post has been copied to Capabilio Pulse
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid,
  removed_reason text
);
create index if not exists social_posts_feed on social.posts (college_id, created_at desc) where removed_at is null;
create index if not exists social_posts_author on social.posts (author_id, created_at desc);

create table if not exists social.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references social.posts(id) on delete cascade,
  author_id uuid not null,
  author_name text not null,
  body text not null check (length(body) between 1 and 600),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists social_comments_post on social.comments (post_id, created_at);
create table if not exists social.likes (
  post_id uuid not null references social.posts(id) on delete cascade,
  user_id uuid not null,
  primary key (post_id, user_id)
);
create table if not exists social.reports (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  post_id uuid not null references social.posts(id) on delete cascade,
  reporter_id uuid not null,
  reason text not null check (length(reason) between 3 and 300),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (post_id, reporter_id)
);

create table if not exists social.conversations (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  a uuid not null,
  b uuid not null,
  last_message_at timestamptz not null default now(),
  check (a < b),
  unique (college_id, a, b)
);
create table if not exists social.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references social.conversations(id) on delete cascade,
  sender_id uuid not null,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists social_messages_chat on social.messages (conversation_id, id desc);

-- the app connects with its own credentials; nothing here is reachable through the public API
alter table social.profiles enable row level security; alter table social.groups enable row level security; alter table social.group_members enable row level security;
alter table social.posts enable row level security; alter table social.comments enable row level security; alter table social.likes enable row level security;
alter table social.reports enable row level security; alter table social.conversations enable row level security; alter table social.messages enable row level security;
