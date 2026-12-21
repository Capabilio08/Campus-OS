-- 031: tells the screen whether a person also belongs to another college. Row-level security hides other colleges' rows from a plain query, so this is a function.
create function platform.person_is_shared(p_user uuid) returns boolean
language sql stable security definer set search_path = platform, pg_temp as $$
  select exists (select 1 from memberships where user_id = p_user and college_id <> platform.current_college());
$$;
revoke all on function platform.person_is_shared(uuid) from public;
grant execute on function platform.person_is_shared(uuid) to erp_app;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on function platform.person_is_shared(uuid) from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on function platform.person_is_shared(uuid) from authenticated; end if;
end $$;
