-- 239_front_desk_digital_ecosystem.sql
-- Digital QR gate passes, Security scan history, PTM parent SMS logging,
-- and targeted Messaging Inbox recipients.

alter table campus_ops.gate_passes
  add column if not exists pass_code text,
  add column if not exists staff_id uuid references hr.staff(id) on delete set null,
  add column if not exists exit_period text,
  add column if not exists attendance_note text,
  add column if not exists exited_at timestamptz,
  add column if not exists valid_until timestamptz,
  add column if not exists issued_by_name text,
  add column if not exists scanned_by_out text,
  add column if not exists scanned_by_in text,
  add column if not exists parent_phone text,
  add column if not exists parent_notified_at timestamptz;

update campus_ops.gate_passes
   set pass_code = 'GP-' || upper(substr(replace(id::text, '-', ''), 1, 8))
 where pass_code is null;

create unique index if not exists idx_gate_passes_pass_code
  on campus_ops.gate_passes (pass_code)
  where pass_code is not null;

create index if not exists idx_gate_passes_college_status_issued
  on campus_ops.gate_passes (college_id, status, issued_at desc);

alter table campus_ops.ptm_meetings
  add column if not exists parent_phone text,
  add column if not exists sms_text text,
  add column if not exists sms_status text not null default 'logged';

alter table campus_ops.inbox_messages
  add column if not exists recipient_staff_id uuid references hr.staff(id) on delete set null;

create table if not exists campus_ops.gate_scan_logs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  gate_pass_id uuid references campus_ops.gate_passes(id) on delete set null,
  visitor_id uuid references campus_ops.visitors(id) on delete set null,
  action text not null check (action in ('pass_issued','pass_exit','pass_return','pass_cancel','visitor_in','visitor_out','parent_in','student_in')),
  subject_name text not null,
  subject_kind text not null default 'visitor',
  pass_code text,
  actor_name text not null default 'Security Desk',
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_gate_scan_logs_college_created
  on campus_ops.gate_scan_logs (college_id, created_at desc);

create table if not exists campus_ops.sms_logs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid references sis.students(id) on delete set null,
  recipient_name text,
  phone text not null,
  channel text not null check (channel in ('ptm','gate_pass','circular','other')),
  message_body text not null,
  delivery_status text not null default 'queued_no_gateway' check (delivery_status in ('queued_no_gateway','sent','failed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_sms_logs_college_created
  on campus_ops.sms_logs (college_id, created_at desc);
