-- A record of every printed report, and pay components the college defines for itself.
create table if not exists fin.print_log (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  report text not null check (length(report) between 2 and 60),
  as_on date,
  printed_by uuid,
  printed_by_name text not null,
  printed_at timestamptz not null default now()
);
create index if not exists fin_print_log_college on fin.print_log (college_id, printed_at desc);

create table if not exists fin.salary_extras (
  college_id uuid not null references platform.colleges(id) on delete cascade,
  staff_id uuid not null,
  name text not null check (length(name) between 1 and 40),
  kind text not null check (kind in ('earning','deduction')),
  amount numeric(12,2) not null check (amount >= 0),
  position int not null default 0,
  primary key (staff_id, kind, name)
);
create table if not exists fin.payslip_extras (
  payslip_id uuid not null references fin.payslips(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('earning','deduction')),
  amount numeric(12,2) not null check (amount >= 0),
  position int not null default 0,
  primary key (payslip_id, kind, name)
);
