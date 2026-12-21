-- 006: the login lookup also returns the college name (for the app shell).
drop function platform.user_colleges(uuid);
create function platform.user_colleges(p_user uuid)
  returns table (college_id uuid, college_name text, role_code text)
  language sql stable security definer set search_path = platform, pg_temp as
$$ select m.college_id, c.name, r.code from memberships m
   join roles r on r.id = m.role_id and r.college_id = m.college_id
   join colleges c on c.id = m.college_id and c.is_active
   where m.user_id = p_user and m.status = 'active' $$;
revoke all on function platform.user_colleges(uuid) from public;
grant execute on function platform.user_colleges(uuid) to erp_app;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function platform.user_colleges(uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function platform.user_colleges(uuid) from authenticated;
  end if;
end $$;
