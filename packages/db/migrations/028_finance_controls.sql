-- 028: inside Expenses: vendors, department budgets, a second approval above a limit, and payroll.

-- ---------- vendors ----------
create table fin.vendors (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  name text not null check (length(name) between 2 and 160),
  contact_person text check (contact_person is null or length(contact_person) <= 120),
  phone text check (phone is null or length(phone) <= 20),
  email text check (email is null or length(email) <= 160),
  gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  address text check (address is null or length(address) <= 400),
  notes text check (notes is null or length(notes) <= 400),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (college_id, id)
);
create unique index vendors_name_per_college on fin.vendors (college_id, lower(name));
alter table fin.expenses add column vendor_id uuid, add foreign key (college_id, vendor_id) references fin.vendors(college_id, id);

-- ---------- a second approval above a limit ----------
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'fin.expenses'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%status%' loop
    execute format('alter table fin.expenses drop constraint %I', c.conname);
  end loop;
  for c in select conname from pg_constraint where conrelid = 'fin.expense_events'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%action%' loop
    execute format('alter table fin.expense_events drop constraint %I', c.conname);
  end loop;
end $$;
alter table fin.expenses add check (status in ('draft','submitted','finance_approved','approved','rejected','paid','cancelled'));
alter table fin.expense_events add check (action in ('created','edited','submitted','first_approved','approved','rejected','returned','paid','cancelled','file_added'));
alter table fin.expenses add column first_approver uuid references platform.users(id), add column first_approved_at timestamptz;

create table fin.expense_settings (
  college_id uuid primary key references platform.colleges(id),
  senior_above numeric(12,2) check (senior_above is null or senior_above > 0),
  senior_when_over_budget boolean not null default true,
  updated_by uuid references platform.users(id),
  updated_at timestamptz not null default now()
);

-- ---------- budgets ----------
create table fin.budgets (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  period text not null check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  department_id uuid,
  category text check (category is null or category in ('salary','equipment','renovation','maintenance','utilities','supplies','events','travel','other')),
  amount numeric(14,2) not null check (amount > 0),
  note text check (note is null or length(note) <= 200),
  updated_by uuid references platform.users(id),
  updated_at timestamptz not null default now(),
  foreign key (college_id, department_id) references acad.departments(college_id, id)
);
create unique index budgets_one_per_scope on fin.budgets (college_id, period, coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(category, ''));

-- ---------- payroll ----------
create table fin.salary_structures (
  staff_id uuid primary key,
  college_id uuid not null,
  basic numeric(12,2) not null default 0 check (basic >= 0), hra numeric(12,2) not null default 0 check (hra >= 0), other_allowance numeric(12,2) not null default 0 check (other_allowance >= 0),
  pf numeric(12,2) not null default 0 check (pf >= 0), esi numeric(12,2) not null default 0 check (esi >= 0), professional_tax numeric(12,2) not null default 0 check (professional_tax >= 0),
  tds numeric(12,2) not null default 0 check (tds >= 0), other_deduction numeric(12,2) not null default 0 check (other_deduction >= 0),
  updated_by uuid references platform.users(id), updated_at timestamptz not null default now(),
  foreign key (college_id, staff_id) references hr.staff(college_id, id)
);
create table fin.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'draft' check (status in ('draft','in_review','approved','paid')),
  created_by uuid not null references platform.users(id),
  approved_by uuid references platform.users(id),
  paid_by uuid references platform.users(id),
  paid_on date,
  payment_method text check (payment_method in ('bank_transfer','upi','cheque','cash')),
  payment_ref text check (payment_ref is null or length(payment_ref) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (college_id, month),
  unique (college_id, id)
);
create table fin.payslips (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  run_id uuid not null,
  staff_id uuid not null,
  basic numeric(12,2) not null, hra numeric(12,2) not null, other_allowance numeric(12,2) not null,
  pf numeric(12,2) not null, esi numeric(12,2) not null, professional_tax numeric(12,2) not null, tds numeric(12,2) not null, other_deduction numeric(12,2) not null,
  lop_days numeric(4,1) not null default 0 check (lop_days >= 0 and lop_days <= 31),
  note text check (note is null or length(note) <= 200),
  unique (run_id, staff_id),
  foreign key (college_id, run_id) references fin.payroll_runs(college_id, id) on delete cascade,
  foreign key (college_id, staff_id) references hr.staff(college_id, id)
);
create table fin.payroll_events (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null, run_id uuid not null, actor uuid not null references platform.users(id),
  action text not null check (action in ('created','edited','sent_for_review','approved','returned','paid')),
  note text check (note is null or length(note) <= 300), at timestamptz not null default now(),
  foreign key (college_id, run_id) references fin.payroll_runs(college_id, id) on delete cascade
);

do $$ declare t text; begin
  foreach t in array array['vendors','expense_settings','budgets','salary_structures','payroll_runs','payslips','payroll_events'] loop
    execute format('alter table fin.%I enable row level security', t);
    execute format('alter table fin.%I force row level security', t);
    execute format('create policy tenant_isolation on fin.%I using (college_id = platform.current_college()) with check (college_id = platform.current_college())', t);
  end loop;
end $$;
grant select, insert, update on fin.vendors, fin.expense_settings, fin.salary_structures, fin.payroll_runs to erp_app;
grant select, insert, update, delete on fin.budgets, fin.payslips to erp_app;
grant select, insert on fin.payroll_events to erp_app;

insert into platform.permissions(code, description) values
  ('expenses.final', 'Give the second approval on large or over-budget expenses, and set budgets and approval rules'),
  ('payroll.manage', 'Set salary structures and prepare payroll');
insert into platform.role_template_permissions values
  ('principal_admin','expenses.final'),('principal_admin','payroll.manage'),('accountant','payroll.manage') on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where tp.permission_code in ('expenses.final','payroll.manage') on conflict do nothing;
