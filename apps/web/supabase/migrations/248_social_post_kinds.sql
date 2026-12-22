-- Posts can be an update, an insight, a project, a resource, a question or an achievement, with an optional link.
alter table social.posts add column if not exists kind text not null default 'update' check (kind in ('update','insight','project','resource','question','achievement'));
alter table social.posts add column if not exists link text check (link is null or (length(link) <= 300 and link ~* '^https?://[^\s]+$'));
