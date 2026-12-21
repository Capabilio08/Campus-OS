-- 024: a head of department assigns subjects to the faculty of their own department.
insert into platform.permissions(code, description) values ('workload.assign', 'Assign subjects to faculty in your department');
insert into platform.role_template_permissions values ('hod','workload.assign'),('principal_admin','workload.assign') on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where tp.permission_code = 'workload.assign' on conflict do nothing;
