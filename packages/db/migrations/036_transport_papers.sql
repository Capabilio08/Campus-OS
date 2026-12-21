-- 036: vehicle papers. Insurance and fitness already live on the route; any other paper (pollution certificate, permit, road tax, service due,
-- GPS subscription...) is a row here with its own expiry date. The transport in-charge is told a month ahead and enters the new date once renewed.

alter table transport.routes add column insurance_ref text check (insurance_ref is null or length(insurance_ref) <= 60);
alter table transport.routes add column fitness_ref text check (fitness_ref is null or length(fitness_ref) <= 60);

create table transport.route_papers (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  route_id uuid not null,
  name text not null check (length(btrim(name)) between 2 and 60),
  expires_on date not null,
  reference text check (reference is null or length(reference) <= 60),
  updated_at timestamptz not null default now(),
  foreign key (college_id, route_id) references transport.routes(college_id, id)
);
create unique index route_papers_name on transport.route_papers (route_id, lower(name));
alter table transport.route_papers enable row level security;
alter table transport.route_papers force row level security;
create policy tenant_isolation on transport.route_papers using (college_id = platform.current_college()) with check (college_id = platform.current_college());
grant select, insert, update on transport.route_papers to erp_app;

-- the transport department: a role that manages routes and vehicles, so papers coming due reach the right person
insert into platform.role_templates(code, name) values ('transport_incharge', 'Transport in-charge');
insert into platform.role_template_permissions values ('transport_incharge', 'transport.read'), ('transport_incharge', 'transport.manage');
insert into platform.roles(college_id, code, name) select c.id, 'transport_incharge', 'Transport in-charge' from platform.colleges c on conflict (college_id, code) do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where r.code = 'transport_incharge' on conflict do nothing;
