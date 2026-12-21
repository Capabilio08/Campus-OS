-- 005_members: the one narrow door for adding a person to the current college.
-- The API checks platform.members_write first; this function enforces the tenant boundary.

create function platform.register_member(p_user uuid, p_email text, p_name text, p_role_code text)
returns uuid language plpgsql security definer set search_path = platform, pg_temp as $$
declare c uuid := platform.current_college(); r uuid; m uuid;
begin
  if c is null then raise exception 'no college context'; end if;
  select id into r from roles where college_id = c and code = p_role_code;
  if r is null then raise exception 'unknown role %', p_role_code; end if;
  insert into users(id, email, full_name) values (p_user, lower(p_email), p_name) on conflict (id) do nothing;
  insert into memberships(college_id, user_id, role_id) values (c, p_user, r) returning id into m;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data)
    values (c, platform.current_user_id(), 'member.invite', 'membership', m::text,
            jsonb_build_object('role', p_role_code, 'user', p_user));
  return m;
end $$;
revoke all on function platform.register_member(uuid,text,text,text) from public;
grant execute on function platform.register_member(uuid,text,text,text) to erp_app;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function platform.register_member(uuid,text,text,text) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function platform.register_member(uuid,text,text,text) from authenticated;
  end if;
end $$;
