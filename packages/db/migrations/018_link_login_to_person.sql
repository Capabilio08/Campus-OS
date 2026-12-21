-- 018: a person in the college may be created before they have a login. The first time they sign in with the same email,
-- their login is linked to that person, so they see their own college, role and classes.
alter table platform.users add column auth_id uuid unique;

create function platform.resolve_user(p_auth uuid, p_email text) returns uuid
language plpgsql security definer set search_path = platform, pg_temp as $$
declare v uuid;
begin
  select id into v from platform.users where id = p_auth or auth_id = p_auth limit 1;
  if v is not null then return v; end if;
  if p_email is not null then
    update platform.users set auth_id = p_auth where auth_id is null and lower(email) = lower(p_email) returning id into v;
  end if;
  return coalesce(v, p_auth);
end $$;
grant execute on function platform.resolve_user(uuid, text) to erp_app;
