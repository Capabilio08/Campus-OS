-- Campus OS finance: quotations, bills and payment proof against an expense, with the file kept in a private bucket.
-- Several quotations per expense are allowed (one per vendor); the principal compares them and one is selected.
create table if not exists fin.expense_files (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  expense_id uuid not null,
  kind text not null check (kind in ('quotation','bill','payment_proof')),
  vendor_id uuid,
  vendor_name text check (vendor_name is null or length(vendor_name) <= 160),
  amount numeric(12,2) check (amount is null or amount > 0),
  valid_until date,
  note text check (note is null or length(note) <= 300),
  is_selected boolean not null default false,
  original_name text not null check (length(original_name) <= 200),
  mime text not null check (mime in ('application/pdf','image/jpeg','image/png')),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  sha256 text,
  storage_key text not null unique,
  uploaded_by uuid not null references platform.users(id),
  created_at timestamptz not null default now(),
  foreign key (college_id, expense_id) references fin.expenses(college_id, id) on delete cascade,
  foreign key (college_id, vendor_id) references fin.vendors(college_id, id)
);
create index if not exists expense_files_expense on fin.expense_files (expense_id, kind);
create unique index if not exists expense_files_one_selected on fin.expense_files (expense_id) where is_selected;
alter table fin.expense_files enable row level security;
alter table fin.expense_files force row level security;
create policy tenant_isolation on fin.expense_files using (college_id = platform.current_college()) with check (college_id = platform.current_college());
grant select, insert, update, delete on fin.expense_files to erp_app;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campus-docs', 'campus-docs', false, 5242880, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do nothing;
