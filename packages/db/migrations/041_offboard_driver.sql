-- 041: when a person leaves the college they stop being the driver of any route (their staff record and history stay).
create or replace function platform.offboard_person(p_user uuid, p_left_on date, p_reason text, p_clear_profile boolean) returns void
language plpgsql security definer set search_path = platform, hr, pg_temp as $$
declare c uuid := platform.current_college();
begin
  perform platform.assert_own_person(p_user, true);
  perform platform.set_person_access(p_user, 'suspended');
  update hr.staff set status = 'resigned', left_on = coalesce(p_left_on, current_date), left_reason = nullif(p_reason, '') where college_id = c and user_id = p_user;
  update transport.routes r set driver_staff_id = null, driver_name = null, driver_phone = null
    from hr.staff s where r.driver_staff_id = s.id and s.college_id = c and s.user_id = p_user;
  if p_clear_profile then
    delete from hr.staff_publications where college_id = c and user_id = p_user;
    delete from hr.staff_profiles where college_id = c and user_id = p_user;
  end if;
  insert into audit_log(college_id, actor_id, action, entity, entity_id, data) values (c, platform.current_user_id(), 'person.leave', 'user', p_user::text, jsonb_build_object('profile_cleared', p_clear_profile));
end $$;
