-- 039: a route's driver is a member of staff, not a copied name and number. The route reads the driver's name and mobile from their staff record,
-- so when the number changes (by the transport admin, or in People) every screen shows the latest one.

alter table transport.routes add column driver_staff_id uuid;
alter table transport.routes add foreign key (college_id, driver_staff_id) references hr.staff(college_id, id);

-- Changes a person's mobile number. Like the other person edits (030) it refuses someone who also belongs to another college.
create function platform.set_person_phone(p_user uuid, p_phone text) returns void
language plpgsql security definer set search_path = platform, hr, pg_temp as $$
begin
  perform platform.assert_own_person(p_user, false);
  update platform.users set phone = p_phone where id = p_user;
end $$;
grant execute on function platform.set_person_phone(uuid, text) to erp_app;
