-- 045: tables and columns for the Campus OS features first built inside capabilio.online (accounts and vouchers, operations modules,
-- transport log, library settings, exam duty). Structure only. Every new table is isolated by college and every new link stays inside one college.
create temp table fk_before on commit drop as select oid from pg_constraint where contype = 'f';

alter table transport.routes
  add column if not exists make_model text,
  add column if not exists fuel_type text check (fuel_type is null or fuel_type in ('diesel','petrol','cng','electric')),
  add column if not exists odometer_km integer check (odometer_km is null or odometer_km >= 0),
  add column if not exists last_service_on date,
  add column if not exists next_service_due date;

create table if not exists transport.staff_riders (
  college_id uuid not null,
  staff_id uuid not null references hr.staff(id) on delete cascade,
  route_id uuid not null,
  stop_id uuid references transport.stops(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (college_id, staff_id),
  foreign key (college_id, route_id) references transport.routes(college_id, id) on delete cascade
);

create table if not exists transport.maintenance_log (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  route_id uuid not null,
  kind text not null check (kind in ('fuel','service','repair','tyres','other')),
  on_date date not null,
  cost numeric(10,2) check (cost is null or cost >= 0),
  odometer_km integer check (odometer_km is null or odometer_km >= 0),
  litres numeric(8,2) check (litres is null or litres >= 0),
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now(),
  foreign key (college_id, route_id) references transport.routes(college_id, id) on delete cascade
);

create index if not exists maintenance_log_route on transport.maintenance_log (route_id, on_date desc);

alter table library.books
  add column if not exists publisher text,
  add column if not exists purchased_on date,
  add column if not exists price numeric(10,2) check (price is null or price >= 0),
  add column if not exists vendor text,
  add column if not exists location text;

alter table library.issues
  alter column student_id drop not null,
  add column if not exists staff_id uuid references hr.staff(id),
  add column if not exists return_condition text check (return_condition is null or return_condition in ('good','damaged','lost')),
  add column if not exists condition_note text check (condition_note is null or length(condition_note) <= 500),
  add column if not exists damage_charge numeric(10,2) not null default 0 check (damage_charge >= 0),
  add column if not exists late_days integer not null default 0,
  add column if not exists fine_paid boolean not null default false;

create table if not exists library.settings (
  college_id uuid primary key references platform.colleges(id),
  fine_per_day numeric(6,2) not null default 2 check (fine_per_day >= 0),
  loan_days integer not null default 14 check (loan_days between 1 and 180),
  max_books integer not null default 3 check (max_books between 1 and 50)
);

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

create schema if not exists campus_ops;

create table if not exists campus_ops.alumni (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid references sis.students(id) on delete set null,
  full_name text not null check (length(full_name) between 2 and 140),
  graduation_year int check (graduation_year between 1950 and 2100),
  department_id uuid references acad.departments(id) on delete set null,
  programme text,
  company text,
  role_title text,
  city text,
  email text,
  linkedin_url text,
  willing_to_mentor boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.alumni_events (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  title text not null check (length(title) between 2 and 160),
  event_on date,
  location text,
  kind text not null default 'reunion' check (kind in ('reunion','webinar','mentoring','networking','fundraiser')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.alumni_mentoring (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  alumni_id uuid not null references campus_ops.alumni(id) on delete cascade,
  student_id uuid not null references sis.students(id) on delete cascade,
  topic text not null check (length(topic) between 2 and 180),
  status text not null default 'active' check (status in ('requested','active','completed','paused')),
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.alumni_donations (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  alumni_id uuid references campus_ops.alumni(id) on delete set null,
  donor_name text not null check (length(donor_name) between 2 and 140),
  amount numeric not null check (amount > 0),
  purpose text not null default 'General endowment',
  donated_on date not null default current_date,
  reference text,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.committees (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  kind text not null check (kind in ('anti_ragging','iqac','grievance','womens_cell','discipline','other')),
  name text not null check (length(name) between 2 and 140),
  mandate text,
  chair_staff_id uuid references hr.staff(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (college_id, name)
);

create table if not exists campus_ops.committee_members (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  committee_id uuid not null references campus_ops.committees(id) on delete cascade,
  member_name text not null check (length(member_name) between 2 and 140),
  role text not null default 'Member',
  member_type text not null default 'faculty' check (member_type in ('faculty','staff','student','external')),
  staff_id uuid references hr.staff(id) on delete set null,
  student_id uuid references sis.students(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.committee_meetings (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  committee_id uuid not null references campus_ops.committees(id) on delete cascade,
  title text not null check (length(title) between 2 and 160),
  met_on date not null default current_date,
  agenda text,
  minutes text,
  action_items text,
  action_status text not null default 'open' check (action_status in ('open','in_progress','completed')),
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.complaints (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  committee_id uuid references campus_ops.committees(id) on delete set null,
  category text not null check (category in ('anti_ragging','grievance','womens_cell','discipline','iqac','academic','facility','other')),
  subject text not null check (length(subject) between 2 and 160),
  details text not null check (length(details) between 4 and 2000),
  is_anonymous boolean not null default false,
  student_id uuid references sis.students(id) on delete set null,
  reporter_name text,
  status text not null default 'open' check (status in ('open','under_review','action_taken','resolved','dismissed')),
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists campus_ops.surveys (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  title text not null check (length(title) between 2 and 160),
  audience text not null default 'students' check (audience in ('students','faculty','parents','alumni')),
  status text not null default 'open' check (status in ('draft','open','closed')),
  responses_count int not null default 0 check (responses_count >= 0),
  avg_rating numeric check (avg_rating between 0 and 5),
  closes_on date,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.certificate_requests (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid not null references sis.students(id) on delete cascade,
  cert_type text not null check (cert_type in ('bonafide','study_conduct','transfer','migration','fee_structure','noc','other')),
  purpose text,
  status text not null default 'requested' check (status in ('requested','processing','ready','issued','rejected')),
  requested_on date not null default current_date,
  issued_on date,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.scholarships (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid not null references sis.students(id) on delete cascade,
  scheme_name text not null check (length(scheme_name) between 2 and 160),
  provider text not null default 'Government',
  amount numeric not null default 0 check (amount >= 0),
  academic_year text,
  status text not null default 'applied' check (status in ('applied','verified','sanctioned','disbursed','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.clubs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  name text not null check (length(name) between 2 and 140),
  category text not null default 'technical' check (category in ('technical','cultural','sports','nss','ncc','literary','social','other')),
  coordinator_staff_id uuid references hr.staff(id) on delete set null,
  members_count int not null default 0 check (members_count >= 0),
  description text,
  created_at timestamptz not null default now(),
  unique (college_id, name)
);

create table if not exists campus_ops.campus_events (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  club_id uuid references campus_ops.clubs(id) on delete set null,
  title text not null check (length(title) between 2 and 160),
  category text not null default 'club' check (category in ('club','sports','nss','ncc','cultural','workshop','hackathon','other')),
  event_on date,
  venue text,
  participants_count int not null default 0 check (participants_count >= 0),
  summary text,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.cocurricular_logs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid not null references sis.students(id) on delete cascade,
  activity text not null check (length(activity) between 2 and 180),
  category text not null default 'club' check (category in ('club','sports','nss','ncc','competition','volunteering','certification','other')),
  achievement text,
  recorded_on date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  request_no text not null,
  item_name text not null check (length(item_name) between 2 and 160),
  department_id uuid references acad.departments(id) on delete set null,
  vendor_id uuid references fin.vendors(id) on delete set null,
  quantity int not null default 1 check (quantity > 0),
  estimated_cost numeric not null default 0 check (estimated_cost >= 0),
  status text not null default 'requested' check (status in ('requested','approved','ordered','received','rejected')),
  justification text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (college_id, request_no)
);

create table if not exists campus_ops.store_items (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  sku text not null,
  name text not null check (length(name) between 2 and 160),
  category text not null default 'Consumable',
  unit text not null default 'pcs',
  qty_in_stock int not null default 0 check (qty_in_stock >= 0),
  reorder_level int not null default 5 check (reorder_level >= 0),
  location text,
  updated_at timestamptz not null default now(),
  unique (college_id, sku)
);

create table if not exists campus_ops.assets (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  asset_tag text not null,
  name text not null check (length(name) between 2 and 160),
  category text not null default 'Equipment',
  department_id uuid references acad.departments(id) on delete set null,
  vendor_id uuid references fin.vendors(id) on delete set null,
  purchase_request_id uuid references campus_ops.purchase_requests(id) on delete set null,
  location text,
  purchase_cost numeric not null default 0 check (purchase_cost >= 0),
  purchased_on date,
  status text not null default 'in_use' check (status in ('in_use','in_store','maintenance','retired')),
  created_at timestamptz not null default now(),
  unique (college_id, asset_tag)
);

create table if not exists campus_ops.asset_maintenance (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  asset_id uuid not null references campus_ops.assets(id) on delete cascade,
  issue text not null check (length(issue) between 2 and 300),
  vendor_name text,
  cost numeric not null default 0 check (cost >= 0),
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  reported_on date not null default current_date,
  resolved_on date,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.visitors (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  visitor_name text not null check (length(visitor_name) between 2 and 140),
  phone text,
  purpose text not null check (length(purpose) between 2 and 240),
  meeting_with text,
  badge_no text,
  checked_in_at timestamptz not null default now(),
  checked_out_at timestamptz
);

create table if not exists campus_ops.gate_passes (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid references sis.students(id) on delete set null,
  person_name text not null check (length(person_name) between 2 and 140),
  kind text not null default 'student' check (kind in ('student','staff','vendor','visitor')),
  reason text not null check (length(reason) between 2 and 240),
  status text not null default 'issued' check (status in ('issued','exited','returned','cancelled')),
  issued_at timestamptz not null default now(),
  returned_at timestamptz
);

create table if not exists campus_ops.circulars (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  title text not null check (length(title) between 2 and 180),
  body text not null check (length(body) between 2 and 3000),
  audience text not null default 'all' check (audience in ('all','students','faculty','parents','staff')),
  department_id uuid references acad.departments(id) on delete set null,
  pinned boolean not null default false,
  published_on date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.ptm_meetings (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  student_id uuid references sis.students(id) on delete set null,
  faculty_staff_id uuid references hr.staff(id) on delete set null,
  department_id uuid references acad.departments(id) on delete set null,
  parent_name text,
  scheduled_on date not null default current_date,
  slot_time text,
  agenda text,
  notes text,
  status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.inbox_messages (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  sender_name text not null check (length(sender_name) between 2 and 140),
  recipient_group text not null default 'all',
  subject text not null check (length(subject) between 2 and 180),
  body text not null check (length(body) between 2 and 2000),
  status text not null default 'sent' check (status in ('sent','unread','replied','archived')),
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.research_projects (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  title text not null check (length(title) between 2 and 200),
  lead_staff_id uuid references hr.staff(id) on delete set null,
  department_id uuid references acad.departments(id) on delete set null,
  funding_agency text,
  funding_amount numeric not null default 0 check (funding_amount >= 0),
  status text not null default 'active' check (status in ('proposed','active','completed','on_hold')),
  started_on date,
  summary text,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.patents (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  title text not null check (length(title) between 2 and 200),
  application_no text,
  inventors text not null check (length(inventors) between 2 and 400),
  department_id uuid references acad.departments(id) on delete set null,
  filed_on date,
  status text not null default 'filed' check (status in ('filed','published','granted','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.grants (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  title text not null check (length(title) between 2 and 200),
  agency text not null check (length(agency) between 2 and 140),
  lead_staff_id uuid references hr.staff(id) on delete set null,
  department_id uuid references acad.departments(id) on delete set null,
  amount numeric not null default 0 check (amount >= 0),
  sanctioned_on date,
  status text not null default 'applied' check (status in ('applied','sanctioned','disbursed','closed')),
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.publications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  title text not null check (length(title) between 2 and 260),
  authors text not null check (length(authors) between 2 and 400),
  venue text,
  kind text not null default 'journal' check (kind in ('journal','conference','book_chapter','monograph')),
  department_id uuid references acad.departments(id) on delete set null,
  published_year int check (published_year between 1950 and 2100),
  doi text,
  indexed_in text,
  created_at timestamptz not null default now()
);

create table if not exists campus_ops.integrations (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  provider_key text not null,
  category text not null check (category in ('payments','biometric','academic_id','workspace','portal')),
  name text not null,
  status text not null default 'not_configured' check (status in ('connected','sandbox','not_configured','pending_verification')),
  endpoint_or_ref text,
  notes text,
  updated_at timestamptz not null default now(),
  unique (college_id, provider_key)
);

create index if not exists idx_alumni_college on campus_ops.alumni(college_id);

create index if not exists idx_complaints_college_status on campus_ops.complaints(college_id, status);

create index if not exists idx_certs_college_status on campus_ops.certificate_requests(college_id, status);

create index if not exists idx_pr_college_status on campus_ops.purchase_requests(college_id, status);

create index if not exists idx_assets_college on campus_ops.assets(college_id);

create index if not exists idx_visitors_college on campus_ops.visitors(college_id, checked_in_at desc);

create index if not exists idx_circulars_college on campus_ops.circulars(college_id, published_on desc);

create index if not exists idx_research_college on campus_ops.research_projects(college_id);

create table if not exists campus_ops.survey_responses (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  survey_id uuid not null references campus_ops.surveys(id) on delete cascade,
  student_id uuid not null references sis.students(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text check (comment is null or length(comment) <= 1000),
  created_at timestamptz not null default now(),
  unique (survey_id, student_id)
);

create index if not exists idx_survey_responses_survey on campus_ops.survey_responses(survey_id);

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

alter table hostel.complaints
  add column if not exists resolution_note text,
  add column if not exists linked_ops_complaint_id uuid references campus_ops.complaints(id) on delete set null;

create index if not exists idx_hostel_complaints_college_status_created
  on hostel.complaints (college_id, status, created_at desc);

create index if not exists idx_hostel_complaints_linked_ops
  on hostel.complaints (linked_ops_complaint_id)
  where linked_ops_complaint_id is not null;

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

alter table hr.staff_attendance
  add column if not exists check_in_at timestamptz,
  add column if not exists check_out_at timestamptz;

create index if not exists idx_att_sessions_college_date_period
  on att.sessions (college_id, held_on desc, period);

create index if not exists idx_hr_staff_att_college_day
  on hr.staff_attendance (college_id, day desc);

alter table acad.periods
  add column if not exists is_break boolean not null default false;

alter table exam.schedule
  add column if not exists exam_type text not null default 'semester_final',
  add column if not exists starts_at text,
  add column if not exists ends_at text,
  add column if not exists section_id uuid references acad.sections(id) on delete set null,
  add column if not exists invigilator_user_id uuid references platform.users(id) on delete set null,
  add column if not exists invigilator_name text,
  add column if not exists notes text,
  add column if not exists notified_at timestamptz;

create index if not exists idx_exam_schedule_college_date
  on exam.schedule (college_id, exam_on asc);

create index if not exists idx_exam_schedule_invigilator
  on exam.schedule (college_id, invigilator_user_id)
  where invigilator_user_id is not null;

create table if not exists platform.user_permissions (
  college_id uuid not null references platform.colleges(id) on delete cascade,
  user_id uuid not null references platform.users(id) on delete cascade,
  permission_code text not null,
  created_at timestamptz not null default now(),
  primary key (college_id, user_id, permission_code)
);

create index if not exists idx_user_permissions_college_user
  on platform.user_permissions (college_id, user_id);

create table if not exists platform.invitations (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id) on delete cascade,
  user_id uuid references platform.users(id) on delete set null,
  role_id uuid references platform.roles(id) on delete set null,
  email text not null,
  full_name text not null,
  phone text,
  permission_count int not null default 0,
  status text not null default 'sent' check (status in ('sent', 'accepted', 'revoked')),
  invite_link text,
  invited_by uuid,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

create index if not exists idx_platform_invitations_college
  on platform.invitations (college_id, created_at desc);

do $$
declare t record; k record; col text; act text; name text;
begin
  -- every new table: forced row security, one college at a time, app role access
  for t in select n.nspname s, c.relname r, c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where c.relkind = 'r' and not c.relrowsecurity and (n.nspname = 'campus_ops'
              or n.nspname || '.' || c.relname in ('transport.staff_riders','transport.maintenance_log','library.settings','fin.expense_files',
                 'fin.accounts','fin.vouchers','fin.voucher_entries','fin.voucher_types','platform.user_permissions','platform.invitations'))
  loop
    execute format('alter table %I.%I enable row level security', t.s, t.r);
    execute format('alter table %I.%I force row level security', t.s, t.r);
    execute format('create policy tenant_isolation on %I.%I using (college_id = platform.current_college()) with check (college_id = platform.current_college())', t.s, t.r);
    execute format('grant select, insert, update, delete on %I.%I to erp_app', t.s, t.r);
  end loop;

  -- foreign key checks ignore row security, so a new single-column link to a college's table is rebuilt as (college_id, id)
  for k in select c.oid, c.conname, c.conrelid::regclass child, c.confrelid::regclass parent, c.confrelid, c.confdeltype, a.attname col
             from pg_constraint c
             join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and array_length(c.conkey, 1) = 1 and c.oid not in (select oid from fk_before)
              and c.confrelid <> 'platform.colleges'::regclass
              and exists (select 1 from pg_attribute p where p.attrelid = c.confrelid and p.attname = 'college_id' and not p.attisdropped)
              and exists (select 1 from pg_attribute q where q.attrelid = c.conrelid and q.attname = 'college_id' and not q.attisdropped)
              and (select attname from pg_attribute where attrelid = c.confrelid and attnum = c.confkey[1]) = 'id'
  loop
    if not exists (select 1 from pg_index i where i.indrelid = k.confrelid and i.indisunique and i.indpred is null and i.indnatts = 2
                     and (select array_agg(attname::text order by attname) from pg_attribute where attrelid = i.indrelid and attnum = any(i.indkey)) = array['college_id','id']) then
      execute format('alter table %s add unique (college_id, id)', k.parent);
    end if;
    act := case k.confdeltype when 'c' then ' on delete cascade' when 'n' then format(' on delete set null (%I)', k.col) else '' end;
    execute format('alter table %s drop constraint %I', k.child, k.conname);
    execute format('alter table %s add constraint %I foreign key (college_id, %I) references %s (college_id, id)%s', k.child, k.conname, k.col, k.parent, act);
  end loop;
end $$;

grant usage on schema campus_ops to erp_app;
insert into library.settings (college_id) select id from platform.colleges on conflict do nothing;
