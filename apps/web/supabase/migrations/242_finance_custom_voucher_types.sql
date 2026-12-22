-- 242_finance_custom_voucher_types.sql
-- Adds configurable Tally voucher types per college and allows custom voucher
-- types in fin.vouchers.

create table if not exists fin.voucher_types (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  code text not null,
  label text not null,
  prefix text not null,
  hint text,
  tone text not null default 'info' check (tone in ('ok','warn','info','neutral','bad')),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  unique (college_id, code)
);

create index if not exists idx_fin_voucher_types_college
  on fin.voucher_types (college_id, is_system desc, label);

alter table fin.vouchers
  drop constraint if exists vouchers_voucher_type_check;

alter table fin.vouchers
  add constraint vouchers_voucher_type_check
  check (length(trim(voucher_type)) >= 2 and length(voucher_type) <= 40);
