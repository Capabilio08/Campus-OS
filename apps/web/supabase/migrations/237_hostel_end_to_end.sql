-- End-to-end Hostel workflows: Admissions -> Hostel Admin requests, Finance -> Hostel fee referrals, and Hostel/Mess timings.

create table if not exists campus_ops.hostel_requests (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid not null references sis.students(id) on delete cascade,
  preferred_block text,
  allocated_block text,
  allocated_floor int,
  allocated_room text,
  entry_date date,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  source text not null default 'admission' check (source in ('admission','manual','student')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists campus_ops.hostel_timings (
  college_id uuid primary key references platform.colleges(id) on delete cascade,
  morning_open text not null default '05:30 AM',
  curfew_time text not null default '09:30 PM',
  breakfast_time text not null default '07:30 AM – 09:00 AM',
  lunch_time text not null default '12:30 PM – 02:00 PM',
  snacks_time text not null default '04:30 PM – 05:30 PM',
  dinner_time text not null default '07:30 PM – 09:00 PM',
  visitor_hours text not null default '04:00 PM – 06:30 PM (Weekends 10:00 AM – 05:00 PM)',
  warden_name text,
  warden_phone text,
  updated_at timestamptz not null default now()
);

create table if not exists campus_ops.hostel_fee_referrals (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid not null references sis.students(id) on delete cascade,
  fee_ledger_id uuid not null references fin.fee_ledger(id) on delete cascade,
  fee_type text not null,
  amount_pending numeric not null default 0 check (amount_pending >= 0),
  due_on date,
  status text not null default 'referred' check (status in ('referred','notified','cleared')),
  note text,
  student_notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (fee_ledger_id)
);

create index if not exists idx_hostel_req_college on campus_ops.hostel_requests(college_id, status);
create index if not exists idx_hostel_fee_ref_college on campus_ops.hostel_fee_referrals(college_id, status);
