-- 240_inventory_proofs_and_quotations.sql
-- Adds proof/photo attachments across Inventory & Assets plus staff vendor
-- quotation uploads with management approval workflow.

create table if not exists campus_ops.inventory_proofs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  entity_type text not null check (entity_type in ('quotation','purchase_request','store_item','asset','maintenance','vendor')),
  entity_id uuid not null,
  proof_kind text not null default 'photo' check (proof_kind in ('photo','quotation','invoice','warranty','receipt','before_photo','after_photo','other')),
  file_name text not null,
  mime_type text not null,
  size_bytes integer not null,
  sha256 text not null,
  storage_key text not null,
  uploaded_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_proofs_entity
  on campus_ops.inventory_proofs (college_id, entity_type, entity_id, created_at desc);

create table if not exists campus_ops.vendor_quotations (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  quote_no text not null unique,
  vendor_id uuid references fin.vendors(id) on delete set null,
  vendor_name text not null,
  item_name text not null,
  category text not null default 'equipment',
  department_id uuid references acad.departments(id) on delete set null,
  quantity integer not null default 1 check (quantity > 0),
  unit_price numeric not null default 0 check (unit_price >= 0),
  total_amount numeric not null default 0 check (total_amount >= 0),
  submitted_by_name text not null,
  notes text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','converted')),
  management_note text,
  decided_by_name text,
  decided_at timestamptz,
  purchase_request_id uuid references campus_ops.purchase_requests(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_vendor_quotations_college_status
  on campus_ops.vendor_quotations (college_id, status, created_at desc);

alter table campus_ops.assets
  add column if not exists serial_no text,
  add column if not exists warranty_until date,
  add column if not exists condition text not null default 'good';

alter table campus_ops.store_items
  add column if not exists last_verified_on date;

alter table campus_ops.asset_maintenance
  add column if not exists resolution_note text;
