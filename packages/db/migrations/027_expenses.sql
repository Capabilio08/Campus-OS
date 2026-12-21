-- 027: money going out. A person raises an expense with a quotation or bill, Finance approves it, an accountant releases the payment.

-- bills and quotations are stored with the same document pipeline as admission documents
do $$ declare c record; begin
  for c in select conname, conrelid::regclass as t from pg_constraint
            where conrelid in ('docs.documents'::regclass, 'docs.document_types'::regclass) and contype = 'c'
              and (pg_get_constraintdef(oid) like '%entity_type%' or pg_get_constraintdef(oid) like '%applies_to%') loop
    execute format('alter table %s drop constraint %I', c.t, c.conname);
  end loop;
end $$;
alter table docs.documents add check (entity_type in ('application','student','staff','expense'));
alter table docs.document_types add check (applies_to in ('application','student','staff','expense'));

create or replace function platform.seed_document_types(p_college uuid) returns void
language sql security definer set search_path = docs, pg_temp as $$
  insert into docs.document_types(college_id, code, label, applies_to, required) values
    (p_college, 'photo',                 'Passport-size photograph',      'application', true),
    (p_college, 'marksheet_10',          'Class 10 marksheet',            'application', true),
    (p_college, 'id_proof',              'Government ID proof',           'application', true),
    (p_college, 'marksheet_12',          'Class 12 marksheet',            'application', false),
    (p_college, 'transfer_certificate',  'Transfer certificate',          'application', false),
    (p_college, 'profile_photo',         'Profile photograph',            'student',     false),
    (p_college, 'profile_photo',         'Profile photograph',            'staff',       false),
    (p_college, 'quotation',             'Quotation or estimate',         'expense',     false),
    (p_college, 'bill',                  'Bill or invoice',               'expense',     false),
    (p_college, 'payment_proof',         'Payment proof',                 'expense',     false)
  on conflict do nothing
$$;
select platform.seed_document_types(id) from platform.colleges;

create table fin.expense_counters (
  college_id uuid not null references platform.colleges(id), year int not null, last_no int not null default 0,
  primary key (college_id, year)
);
create table fin.expenses (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  expense_no text not null,
  title text not null check (length(title) between 3 and 160),
  category text not null check (category in ('salary','equipment','renovation','maintenance','utilities','supplies','events','travel','other')),
  department_id uuid,
  vendor text check (vendor is null or length(vendor) <= 160),
  description text check (description is null or length(description) <= 2000),
  needed_by date,
  estimated_amount numeric(12,2) not null check (estimated_amount > 0),
  approved_amount numeric(12,2) check (approved_amount is null or approved_amount > 0),
  status text not null default 'draft' check (status in ('draft','submitted','approved','rejected','paid','cancelled')),
  requested_by uuid not null references platform.users(id),
  decided_by uuid references platform.users(id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 300),
  paid_by uuid references platform.users(id),
  paid_on date,
  paid_amount numeric(12,2) check (paid_amount is null or paid_amount > 0),
  payment_method text check (payment_method in ('bank_transfer','upi','cheque','cash')),
  payment_ref text check (payment_ref is null or length(payment_ref) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (college_id, expense_no),
  unique (college_id, id),
  foreign key (college_id, department_id) references acad.departments(college_id, id)
);
create index on fin.expenses (college_id, status, created_at desc);
create index on fin.expenses (college_id, category, paid_on);
create index on fin.expenses (requested_by, created_at desc);

create table fin.expense_events (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  expense_id uuid not null,
  actor uuid not null references platform.users(id),
  action text not null check (action in ('created','edited','submitted','approved','rejected','returned','paid','cancelled','file_added')),
  note text check (note is null or length(note) <= 300),
  at timestamptz not null default now(),
  foreign key (college_id, expense_id) references fin.expenses(college_id, id) on delete cascade
);
create index on fin.expense_events (expense_id, at);

do $$ declare t text; begin
  foreach t in array array['expense_counters','expenses','expense_events'] loop
    execute format('alter table fin.%I enable row level security', t);
    execute format('alter table fin.%I force row level security', t);
    execute format('create policy tenant_isolation on fin.%I using (college_id = platform.current_college()) with check (college_id = platform.current_college())', t);
  end loop;
end $$;
grant select, insert, update on fin.expense_counters to erp_app;
grant select, insert, update on fin.expenses to erp_app;
grant select, insert on fin.expense_events to erp_app;

insert into platform.permissions(code, description) values
  ('expenses.request', 'Raise an expense with its quotation or bill'),
  ('expenses.read',    'See every expense and the expense reports'),
  ('expenses.approve', 'Approve or reject an expense'),
  ('expenses.pay',     'Release the payment for an approved expense');
insert into platform.role_template_permissions values
  ('principal_admin','expenses.request'),('principal_admin','expenses.read'),('principal_admin','expenses.approve'),('principal_admin','expenses.pay'),
  ('accountant','expenses.request'),('accountant','expenses.read'),('accountant','expenses.approve'),('accountant','expenses.pay'),
  ('registrar','expenses.request'),('registrar','expenses.read'),
  ('hod','expenses.request'),('faculty','expenses.request'),
  ('office_staff','expenses.request'),('clerk','expenses.request'),('lab_assistant','expenses.request'),('librarian','expenses.request'),('pe_coordinator','expenses.request')
  on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
   where tp.permission_code like 'expenses.%' on conflict do nothing;
