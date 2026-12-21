-- 044: the placement team. Capabilio already has a TPO role; CapOS now has it too, so a Training and placement officer can record company visits and move
-- students through shortlisting and offers without being given anything else.
insert into platform.role_templates(code, name) values ('tpo', 'Training and placement officer');
insert into platform.role_template_permissions values ('tpo', 'placements.read'), ('tpo', 'placements.manage');
insert into platform.roles(college_id, code, name) select c.id, 'tpo', 'Training and placement officer' from platform.colleges c on conflict (college_id, code) do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where r.code = 'tpo' on conflict do nothing;
