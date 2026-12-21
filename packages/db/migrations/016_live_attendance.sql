-- 016: live attendance (when a class was taken, and for which period), and the management tier above the principal.
alter table att.sessions add column taken_at timestamptz not null default now();
alter table att.sessions add column period smallint not null default 0 check (period between 0 and 12);
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'att.sessions'::regclass and contype = 'u' loop
    execute format('alter table att.sessions drop constraint %I', c);
  end loop;
end $$;
alter table att.sessions add constraint sessions_class_once unique (offering_id, held_on, period);
create index on att.sessions (college_id, held_on);

insert into platform.permissions(code, description) values ('attendance.override', 'Take or correct attendance for any class, not only your own');

-- chairman, CEO and director sit above the principal: they see everything and change nothing by default
insert into platform.role_templates(code, name) values ('chairman', 'Chairman'), ('ceo', 'CEO'), ('director', 'Director');
insert into platform.roles(college_id, code, name)
  select c.id, t.code, t.name from platform.colleges c, (values ('chairman', 'Chairman'), ('ceo', 'CEO'), ('director', 'Director')) as t(code, name)
  on conflict (college_id, code) do nothing;
insert into platform.role_template_permissions(template_code, permission_code)
  select t.code, p.code from (values ('chairman'), ('ceo'), ('director')) as t(code), platform.permissions p
   where p.code ~ '(\.read|_read)$'
  on conflict do nothing;
insert into platform.role_template_permissions values ('principal_admin', 'attendance.override'), ('hod', 'attendance.override') on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code
    from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where r.code in ('chairman', 'ceo', 'director') or tp.permission_code = 'attendance.override'
  on conflict do nothing;
