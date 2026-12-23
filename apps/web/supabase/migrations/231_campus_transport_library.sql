-- Campus OS: complete transport and library cycles on the ERP schemas (same database).

-- ---------- transport ----------
alter table transport.routes
  add column if not exists make_model text,
  add column if not exists fuel_type text check (fuel_type is null or fuel_type in ('diesel','petrol','cng','electric')),
  add column if not exists odometer_km integer check (odometer_km is null or odometer_km >= 0),
  add column if not exists last_service_on date,
  add column if not exists next_service_due date;

-- staff who ride a bus (students ride through campus.student_services)
create table if not exists transport.staff_riders (
  college_id uuid not null,
  staff_id uuid not null references hr.staff(id) on delete cascade,
  route_id uuid not null,
  stop_id uuid references transport.stops(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (college_id, staff_id),
  foreign key (college_id, route_id) references transport.routes(college_id, id) on delete cascade
);

-- fuel, service and repair log per vehicle
create table if not exists transport.maintenance_log (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  route_id uuid not null,
  kind text not null check (kind in ('fuel','service','repair','tyres','other')),
  on_date date not null,
  cost numeric(10,2) check (cost is null or cost >= 0),
  odometer_km integer check (odometer_km is null or odometer_km >= 0),
  litres numeric(8,2) check (litres is null or litres >= 0),
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now(),
  foreign key (college_id, route_id) references transport.routes(college_id, id) on delete cascade
);
create index if not exists maintenance_log_route on transport.maintenance_log (route_id, on_date desc);

-- ---------- library ----------
alter table library.books
  add column if not exists publisher text,
  add column if not exists purchased_on date,
  add column if not exists price numeric(10,2) check (price is null or price >= 0),
  add column if not exists vendor text,
  add column if not exists location text;   -- where it is kept: room, almirah or rack; `shelf` is the shelf within it

alter table library.issues
  alter column student_id drop not null,
  add column if not exists staff_id uuid references hr.staff(id),
  add column if not exists return_condition text check (return_condition is null or return_condition in ('good','damaged','lost')),
  add column if not exists condition_note text check (condition_note is null or length(condition_note) <= 500),
  add column if not exists damage_charge numeric(10,2) not null default 0 check (damage_charge >= 0),
  add column if not exists late_days integer not null default 0,
  add column if not exists fine_paid boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'issues_one_borrower') then
    alter table library.issues add constraint issues_one_borrower check ((student_id is not null) <> (staff_id is not null));
  end if;
end $$;

create table if not exists library.settings (
  college_id uuid primary key references platform.colleges(id),
  fine_per_day numeric(6,2) not null default 2 check (fine_per_day >= 0),
  loan_days integer not null default 14 check (loan_days between 1 and 180),
  max_books integer not null default 3 check (max_books between 1 and 50)
);
insert into library.settings (college_id) select id from platform.colleges on conflict do nothing;

-- row-level security, same shape as the ERP's other tables
do $$ declare t text; begin
  foreach t in array array['transport.staff_riders','transport.maintenance_log'] loop
    execute format('alter table %s enable row level security', t);
    execute format('alter table %s force row level security', t);
    execute format('create policy tenant_isolation on %s using (college_id = platform.current_college()) with check (college_id = platform.current_college())', t);
    execute format('grant select, insert, update, delete on %s to erp_app', t);
  end loop;
end $$;
alter table library.settings enable row level security;
alter table library.settings force row level security;
create policy tenant_isolation on library.settings using (college_id = platform.current_college()) with check (college_id = platform.current_college());
grant select, update on library.settings to erp_app;
