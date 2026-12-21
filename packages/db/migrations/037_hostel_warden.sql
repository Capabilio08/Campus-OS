-- 037: the hostel department. A warden manages hostel blocks, rooms and residents, the way the transport in-charge (036) manages routes and buses.
insert into platform.role_templates(code, name) values ('hostel_warden', 'Hostel warden');
insert into platform.role_template_permissions values ('hostel_warden', 'hostel.read'), ('hostel_warden', 'hostel.manage');
insert into platform.roles(college_id, code, name) select c.id, 'hostel_warden', 'Hostel warden' from platform.colleges c on conflict (college_id, code) do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where r.code = 'hostel_warden' on conflict do nothing;
