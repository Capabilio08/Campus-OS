-- Campus OS Extended Modules (15–22): Alumni, Committees & Compliance, Student Services & Campus Life,
-- Inventory/Purchase/Assets, Front Desk & Communication, Research & Projects, Analytics saved queries, Integrations.
-- Every table is scoped strictly by college_id and connects cleanly to existing ERP schemas (sis, hr, acad, fin).

create schema if not exists campus_ops;

-- ---------------------------------------------------------------- 15. Alumni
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

-- ---------------------------------------------------------------- 16. Committees & Compliance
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

-- ---------------------------------------------------------------- 17. Student Services & Campus Life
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

-- ---------------------------------------------------------------- 18. Inventory, Purchase & Assets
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

-- ---------------------------------------------------------------- 19. Front Desk & Communication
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

-- ---------------------------------------------------------------- 20. Research & Projects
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

-- ---------------------------------------------------------------- 22. Integrations Registry
-- Stores connection metadata and verification state only; never stores raw API secrets.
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

-- Indexes for fast college-scoped lookups
create index if not exists idx_alumni_college on campus_ops.alumni(college_id);
create index if not exists idx_complaints_college_status on campus_ops.complaints(college_id, status);
create index if not exists idx_certs_college_status on campus_ops.certificate_requests(college_id, status);
create index if not exists idx_pr_college_status on campus_ops.purchase_requests(college_id, status);
create index if not exists idx_assets_college on campus_ops.assets(college_id);
create index if not exists idx_visitors_college on campus_ops.visitors(college_id, checked_in_at desc);
create index if not exists idx_circulars_college on campus_ops.circulars(college_id, published_on desc);
create index if not exists idx_research_college on campus_ops.research_projects(college_id);
