-- 030: people without email, and the whole life of a person in the college: add, change role, give or take away access, leave, return.
-- Drivers, cleaners and other staff often have only a name and a mobile number, so a person no longer needs an email or a login.

alter table platform.users alter column email drop not null;
alter table platform.users add column phone text check (phone is null or phone ~ '^\+?[0-9][0-9 ()-]{5,17}$');
create index users_phone on platform.users (phone) where phone is not null;
alter table hr.staff add column left_on date, add column left_reason text check (left_reason is null or length(left_reason) <= 300);

insert into platform.permissions(code, description) values ('profile.edit', 'Write and update your own staff profile and bio');
insert into platform.role_template_permissions values ('principal_admin','profile.edit'),('hod','profile.edit'),('faculty','profile.edit'),('pe_coordinator','profile.edit') on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where tp.permission_code = 'profile.edit' on conflict do nothing;

-- Every function below runs inside the tenant context of the signed-in administrator. The API checks platform.members_write first;
-- these functions enforce the college boundary and the rules that must never be broken (the last administrator, yourself, people shared with another college).

create function platform.register_person(p_name text, p_phone text, p_email text, p_role_code text, p_staff_type text, p_designation text, p_department uuid, p_joined date, p_employee_no text)
returns uuid language plpgsql security definer set search_path = platform, hr, pg_temp as $$
declare c uuid := platform.current_college(); r uuid; u uuid := gen_random_uuid(); no text; n int; pre text;
begin
  if c is null then raise exception 'no college context'; end if;
  select id into r from roles where college_id = c and code = p_role_code;
  if r is null then raise exception 'unknown role %', p_role_code; end if;
  if p_staff_type is not null and p_staff_type not in ('teaching','non_teaching') then raise exception 'unknown staff type %', p_staff_type; end if;
  if nullif(p_email, '') is not null and exists (select 1 from users where lower(email) = lower(p_email)) then raise exception 'That email already belongs to someone' using errcode = '23505'; end if;
  insert into users(id, email, full_name, phone) values (u, nullif(lower(p_email), ''), p_name, nullif(p_phone, ''));
  insert into memberships(college_id, user_id, role_id) values (c, u, r);
  if p_staff_type is not null then
    pre := case p_staff_type when 'teaching' then 'T' else 'N' end;
    no := nullif(p_employee_no, '');
    if no is null then
      select coalesce(max(substring(employee_no from '^[A-Z]+([0-9]+)$')::int), 0) + 1 into n from hr.staff where college_id = c and employee_no like pre || '%';
      no := pre || lpad(n::text, 4, '0');
    end if;
    insert into hr.staff(college_id, user_id, employee_no, kind, department_id, designation, joined_on)
      values (c, u, no, p_staff_type, p_department, coalesce(nullif(p_designation, ''), 'Staff'), p_joined);
  end if;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data)
    values (c, platform.current_user_id(), 'person.add', 'user', u::text, jsonb_build_object('role', p_role_code, 'staff', p_staff_type, 'has_email', nullif(p_email, '') is not null));
  return u;
end $$;

-- the person must belong to this college, and the shared account details may only be edited when they belong to no other college
create function platform.assert_own_person(p_user uuid, p_shared_ok boolean) returns void
language plpgsql security definer set search_path = platform, hr, pg_temp as $$
declare c uuid := platform.current_college();
begin
  if c is null then raise exception 'no college context'; end if;
  if not exists (select 1 from memberships where college_id = c and user_id = p_user) and not exists (select 1 from hr.staff where college_id = c and user_id = p_user) then raise exception 'person not found' using errcode = 'P0002'; end if;
  if not p_shared_ok and exists (select 1 from memberships where user_id = p_user and college_id <> c) then raise exception 'That person also belongs to another college, so only their own college admin or they themselves can change these details'; end if;
end $$;

create function platform.update_person(p_user uuid, p_name text, p_phone text, p_email text, p_designation text, p_department uuid, p_qualification text, p_joined date)
returns void language plpgsql security definer set search_path = platform, hr, pg_temp as $$
declare c uuid := platform.current_college(); cur_email text; cur_auth uuid;
begin
  perform platform.assert_own_person(p_user, false);
  select email, auth_id into cur_email, cur_auth from users where id = p_user;
  if nullif(lower(p_email), '') is distinct from cur_email and cur_auth is not null then raise exception 'This person already signs in with their email, so it cannot be changed here'; end if;
  if nullif(lower(p_email), '') is not null and exists (select 1 from users where lower(email) = lower(p_email) and id <> p_user) then raise exception 'That email already belongs to someone' using errcode = '23505'; end if;
  update users set full_name = p_name, phone = nullif(p_phone, ''), email = case when cur_auth is null then nullif(lower(p_email), '') else email end where id = p_user;
  update hr.staff set designation = coalesce(nullif(p_designation, ''), designation), department_id = p_department, qualification = nullif(p_qualification, ''), joined_on = p_joined where college_id = c and user_id = p_user;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data) values (c, platform.current_user_id(), 'person.update', 'user', p_user::text, '{}'::jsonb);
end $$;

create function platform.set_person_roles(p_user uuid, p_roles text[]) returns void
language plpgsql security definer set search_path = platform, hr, pg_temp as $$
declare c uuid := platform.current_college(); rc text; rid uuid; st text;
begin
  perform platform.assert_own_person(p_user, true);
  if coalesce(array_length(p_roles, 1), 0) = 0 then raise exception 'A person needs at least one role'; end if;
  foreach rc in array p_roles loop
    if not exists (select 1 from roles where college_id = c and roles.code = rc) then raise exception 'unknown role %', rc; end if;
  end loop;
  if not ('principal_admin' = any(p_roles)) and exists (select 1 from memberships m join roles r on r.id = m.role_id where m.college_id = c and m.user_id = p_user and r.code = 'principal_admin')
     and not exists (select 1 from memberships m join roles r on r.id = m.role_id where m.college_id = c and m.user_id <> p_user and r.code = 'principal_admin' and m.status = 'active') then
    raise exception 'The college needs at least one administrator, so this role cannot be taken away';
  end if;
  select coalesce(min(status), 'active') into st from memberships where college_id = c and user_id = p_user;
  delete from memberships m using roles r where m.role_id = r.id and m.college_id = c and m.user_id = p_user and not (r.code = any(p_roles));
  foreach rc in array p_roles loop
    select id into rid from roles where college_id = c and roles.code = rc;
    insert into memberships(college_id, user_id, role_id, status) values (c, p_user, rid, st) on conflict (college_id, user_id, role_id) do nothing;
  end loop;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data) values (c, platform.current_user_id(), 'person.roles', 'user', p_user::text, jsonb_build_object('roles', p_roles));
end $$;

create function platform.set_person_access(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = platform, hr, pg_temp as $$
declare c uuid := platform.current_college();
begin
  perform platform.assert_own_person(p_user, true);
  if p_status not in ('active', 'suspended') then raise exception 'unknown status'; end if;
  if p_status = 'suspended' then
    if p_user = platform.current_user_id() then raise exception 'You cannot suspend your own access'; end if;
    if exists (select 1 from memberships m join roles r on r.id = m.role_id where m.college_id = c and m.user_id = p_user and r.code = 'principal_admin')
       and not exists (select 1 from memberships m join roles r on r.id = m.role_id where m.college_id = c and m.user_id <> p_user and r.code = 'principal_admin' and m.status = 'active') then
      raise exception 'The college needs at least one active administrator';
    end if;
  end if;
  update memberships set status = p_status where college_id = c and user_id = p_user;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data) values (c, platform.current_user_id(), 'person.access', 'user', p_user::text, jsonb_build_object('status', p_status));
end $$;

-- a person leaves: they stay on record (their payroll, attendance and classes keep their history) but lose access and drop out of the working lists
create function platform.offboard_person(p_user uuid, p_left_on date, p_reason text, p_clear_profile boolean) returns void
language plpgsql security definer set search_path = platform, hr, pg_temp as $$
declare c uuid := platform.current_college();
begin
  perform platform.assert_own_person(p_user, true);
  perform platform.set_person_access(p_user, 'suspended');
  update hr.staff set status = 'resigned', left_on = coalesce(p_left_on, current_date), left_reason = nullif(p_reason, '') where college_id = c and user_id = p_user;
  if p_clear_profile then
    delete from hr.staff_publications where college_id = c and user_id = p_user;
    delete from hr.staff_profiles where college_id = c and user_id = p_user;
  end if;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data) values (c, platform.current_user_id(), 'person.leave', 'user', p_user::text, jsonb_build_object('profile_cleared', p_clear_profile));
end $$;

create function platform.rehire_person(p_user uuid) returns void
language plpgsql security definer set search_path = platform, hr, pg_temp as $$
declare c uuid := platform.current_college();
begin
  perform platform.assert_own_person(p_user, true);
  update hr.staff set status = 'active', left_on = null, left_reason = null where college_id = c and user_id = p_user;
  update memberships set status = 'active' where college_id = c and user_id = p_user;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data) values (c, platform.current_user_id(), 'person.return', 'user', p_user::text, '{}'::jsonb);
end $$;

-- after an invite is sent, remember which login belongs to this person (and give them the email if they had none)
create function platform.link_login(p_user uuid, p_auth uuid, p_email text) returns void
language plpgsql security definer set search_path = platform, hr, pg_temp as $$
declare c uuid := platform.current_college();
begin
  perform platform.assert_own_person(p_user, false);
  if exists (select 1 from users where id = p_user and auth_id is not null) then raise exception 'This person already has a login'; end if;
  update users set email = coalesce(email, lower(p_email)), auth_id = p_auth where id = p_user;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data) values (c, platform.current_user_id(), 'person.invite', 'user', p_user::text, '{}'::jsonb);
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'platform.register_person(text,text,text,text,text,text,uuid,date,text)', 'platform.assert_own_person(uuid,boolean)', 'platform.update_person(uuid,text,text,text,text,uuid,text,date)',
    'platform.set_person_roles(uuid,text[])', 'platform.set_person_access(uuid,text)', 'platform.offboard_person(uuid,date,text,boolean)', 'platform.rehire_person(uuid)', 'platform.link_login(uuid,uuid,text)'] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to erp_app', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
  end loop;
end $$;
