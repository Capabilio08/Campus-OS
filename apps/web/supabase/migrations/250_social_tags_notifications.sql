-- Tagging people and the college in a post, and the notifications that tagging (and follows, comments, mentoring) sends.
alter table social.posts add column if not exists tag_college boolean not null default false;
create table if not exists social.post_tags (
  post_id uuid not null references social.posts(id) on delete cascade,
  user_id uuid not null,
  primary key (post_id, user_id)
);
create table if not exists social.notifications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('mention','college_tag','comment','follow','mentor','message')),
  actor_id uuid,
  actor_name text not null,
  post_id uuid references social.posts(id) on delete cascade,
  text text not null check (length(text) <= 300),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists social_notifications_inbox on social.notifications (user_id, created_at desc) where read_at is null;
alter table social.post_tags enable row level security; alter table social.notifications enable row level security;
