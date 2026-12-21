-- 038: fee plans. A plan says what is charged (type, amount, due date), for which academic year, and to whom: everyone, only hostel residents,
-- or only college-bus riders (optionally on one route). Fees are then raised on the student's ledger automatically: tuition at enrolment,
-- the hostel fee when a student is placed in a room, the bus fee when they take a route. Moving out waives what is still unpaid.

create table fin.fee_plans (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  name text not null check (length(name) between 2 and 80),
  fee_type text not null check (fee_type in ('tuition','transport','hostel','mess','exam','lab','library','sports','fine','other')),
  academic_year_id uuid not null,
  program_id uuid,
  admitted_year_id uuid,
  applies_to text not null default 'all' check (applies_to in ('all','hostel','bus')),
  bus_route text check (bus_route is null or applies_to = 'bus'),
  amount numeric(10,2) not null check (amount >= 0),
  due_on date not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (college_id, id),
  foreign key (college_id, academic_year_id) references acad.academic_years(college_id, id),
  foreign key (college_id, admitted_year_id) references acad.academic_years(college_id, id),
  foreign key (college_id, program_id) references acad.programs(college_id, id)
);
create unique index fee_plans_name on fin.fee_plans (college_id, lower(name), academic_year_id);
alter table fin.fee_plans enable row level security;
alter table fin.fee_plans force row level security;
create policy tenant_isolation on fin.fee_plans using (college_id = platform.current_college()) with check (college_id = platform.current_college());
grant select, insert, update on fin.fee_plans to erp_app;

alter table fin.fee_ledger add column plan_id uuid references fin.fee_plans(id);
create unique index fee_ledger_plan_student on fin.fee_ledger (student_id, plan_id) where plan_id is not null;
