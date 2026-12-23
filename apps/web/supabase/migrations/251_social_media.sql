-- Photos and PDFs on posts, and a photo on a story.
alter table social.posts add column if not exists image_path text check (image_path is null or length(image_path) <= 300);
alter table social.posts add column if not exists attachment_path text check (attachment_path is null or length(attachment_path) <= 300);
alter table social.posts add column if not exists attachment_name text check (attachment_name is null or length(attachment_name) <= 120);
alter table social.stories add column if not exists image_path text check (image_path is null or length(image_path) <= 300);
