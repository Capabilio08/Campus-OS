-- 241_tally_accounting_system.sql
-- Adds Tally-style double-entry accounting (Chart of Accounts, Vouchers,
-- Voucher Entries) inside the fin schema alongside existing ERP billing/payroll.

create table if not exists fin.accounts (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  code text not null,
  name text not null,
  group_type text not null check (group_type in ('asset','liability','income','expense','equity')),
  sub_group text,
  opening_balance numeric(14,2) not null default 0 check (opening_balance >= 0),
  opening_side text not null default 'debit' check (opening_side in ('debit','credit')),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  unique (college_id, code)
);

create index if not exists idx_fin_accounts_college_group
  on fin.accounts (college_id, group_type, code);

create table if not exists fin.vouchers (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  voucher_no text not null,
  voucher_type text not null check (voucher_type in ('receipt','payment','contra','journal','purchase','sales')),
  voucher_date date not null default current_date,
  reference text,
  narration text not null,
  source_type text,
  source_id text,
  total_amount numeric(14,2) not null default 0 check (total_amount >= 0),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (college_id, voucher_no)
);

create unique index if not exists idx_fin_vouchers_source
  on fin.vouchers (college_id, source_type, source_id)
  where source_type is not null and source_id is not null;

create index if not exists idx_fin_vouchers_college_date
  on fin.vouchers (college_id, voucher_date desc, created_at desc);

create table if not exists fin.voucher_entries (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  voucher_id uuid not null references fin.vouchers(id) on delete cascade,
  account_id uuid not null references fin.accounts(id),
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  line_note text,
  check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);

create index if not exists idx_fin_voucher_entries_voucher
  on fin.voucher_entries (voucher_id);

create index if not exists idx_fin_voucher_entries_account
  on fin.voucher_entries (college_id, account_id);
