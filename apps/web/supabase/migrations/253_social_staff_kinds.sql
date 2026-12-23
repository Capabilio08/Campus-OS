-- Staff can share project ideas and teaching materials.
alter table social.posts drop constraint if exists posts_kind_check;
alter table social.posts add constraint posts_kind_check check (kind in ('update','insight','project','resource','question','achievement','idea','material'));
