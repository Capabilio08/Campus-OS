-- The public page is a social page that promotes the college (like a company page): cover, logo, photos, follows and likes.
alter table campus_ops.public_page add column if not exists cover_path text check (cover_path is null or length(cover_path) <= 300);
alter table campus_ops.public_page add column if not exists logo_path text check (logo_path is null or length(logo_path) <= 300);
alter table campus_ops.public_page add column if not exists college_type text check (college_type is null or length(college_type) <= 60);

alter table campus_ops.public_posts add column if not exists images text[] not null default '{}';
alter table campus_ops.public_posts drop constraint if exists public_posts_images_max;
alter table campus_ops.public_posts add constraint public_posts_images_max check (cardinality(images) <= 6);
-- exam circulars and notices are not for the public page
delete from campus_ops.public_posts where kind in ('circular', 'notice');
alter table campus_ops.public_posts drop constraint if exists public_posts_kind_check;
alter table campus_ops.public_posts add constraint public_posts_kind_check check (kind in ('update','news','achievement','event','admission','placement','campus','insight'));

create table if not exists campus_ops.page_follows (
  college_id uuid not null references platform.colleges(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (college_id, user_id)
);
create table if not exists campus_ops.post_likes (
  post_id uuid not null references campus_ops.public_posts(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table campus_ops.page_follows enable row level security;
alter table campus_ops.post_likes enable row level security;
