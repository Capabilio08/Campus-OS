-- 023: how each person wants the application to look, and who may see their contact details.
create table platform.user_preferences (
  user_id uuid primary key references platform.users(id),
  theme text not null default 'light' check (theme in ('light', 'dark', 'system')),
  font text not null default 'inter' check (font in ('inter', 'atkinson', 'serif')),
  text_size int not null default 100 check (text_size in (90, 100, 112, 125)),
  accent text not null default 'orange' check (accent in ('orange', 'indigo', 'teal', 'rose')),
  reduce_motion boolean not null default false,
  show_phone boolean not null default true,
  show_email boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table platform.user_preferences enable row level security;
alter table platform.user_preferences force row level security;
create policy own_preferences on platform.user_preferences using (user_id = platform.current_user_id()) with check (user_id = platform.current_user_id());
grant select, insert, update on platform.user_preferences to erp_app;

-- others need only the two contact switches, never the rest
create function platform.contact_visibility(p_user uuid) returns table (show_phone boolean, show_email boolean)
language sql stable security definer set search_path = platform, pg_temp as $$
  select coalesce((select up.show_phone from platform.user_preferences up where up.user_id = p_user), true),
         coalesce((select up.show_email from platform.user_preferences up where up.user_id = p_user), true);
$$;
grant execute on function platform.contact_visibility(uuid) to erp_app;
