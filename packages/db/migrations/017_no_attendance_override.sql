-- 017: only the teacher assigned to a class takes its attendance. The override permission added in 016 is withdrawn.
delete from platform.role_permissions where permission_code = 'attendance.override';
delete from platform.role_template_permissions where permission_code = 'attendance.override';
delete from platform.permissions where code = 'attendance.override';
