-- 015: transport, hostel and mess, library, placements, payments, daily attendance and exam schedules.
create schema transport; create schema hostel; create schema library; create schema placement;
grant usage on schema transport, hostel, library, placement to erp_app;

-- ---------- transport ----------
create table transport.routes (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  name text not null check (length(name) between 2 and 80),
  vehicle_no text, driver_name text, driver_phone text,
  capacity int not null default 40 check (capacity between 1 and 120),
  insurance_expiry date, fitness_expiry date,
  unique (college_id, name), unique (college_id, id)
);
create table transport.stops (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  route_id uuid not null,
  name text not null check (length(name) between 2 and 80),
  seq int not null check (seq >= 1),
  pickup_time time,
  unique (route_id, name),
  foreign key (college_id, route_id) references transport.routes(college_id, id)
);

-- ---------- hostel and mess ----------
create table hostel.blocks (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  name text not null check (length(name) between 1 and 60),
  kind text not null default 'boys' check (kind in ('boys','girls','mixed')),
  unique (college_id, name), unique (college_id, id)
);
create table hostel.rooms (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  block_id uuid not null,
  room_no text not null check (length(room_no) between 1 and 20),
  capacity int not null default 3 check (capacity between 1 and 12),
  unique (block_id, room_no),
  foreign key (college_id, block_id) references hostel.blocks(college_id, id)
);
create table hostel.mess_menu (
  college_id uuid not null references platform.colleges(id),
  weekday smallint not null check (weekday between 1 and 7),
  meal text not null check (meal in ('breakfast','lunch','snacks','dinner')),
  items text not null check (length(items) between 2 and 300),
  primary key (college_id, weekday, meal)
);
create table hostel.complaints (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  student_id uuid,
  category text not null check (category in ('mess','room','maintenance','other')),
  body text not null check (length(body) between 3 and 500),
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (college_id, student_id) references sis.students(college_id, id)
);
create index on hostel.complaints (college_id, status, created_at desc);

-- ---------- library ----------
create table library.books (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  isbn text not null check (length(isbn) between 5 and 20),
  title text not null check (length(title) between 2 and 200),
  author text not null check (length(author) between 2 and 160),
  category text not null default 'General',
  copies int not null default 1 check (copies between 1 and 500),
  shelf text,
  unique (college_id, isbn), unique (college_id, id)
);
create table library.issues (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  book_id uuid not null,
  student_id uuid not null,
  issued_on date not null default current_date,
  due_on date not null,
  returned_on date,
  fine numeric(8,2) not null default 0 check (fine >= 0),
  foreign key (college_id, book_id) references library.books(college_id, id),
  foreign key (college_id, student_id) references sis.students(college_id, id)
);
create index on library.issues (college_id, returned_on, due_on);
create index on library.issues (book_id) where returned_on is null;

-- ---------- placements ----------
create table placement.companies (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references platform.colleges(id),
  name text not null check (length(name) between 2 and 120),
  sector text, city text,
  unique (college_id, name), unique (college_id, id)
);
create table placement.drives (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  company_id uuid not null,
  role text not null check (length(role) between 2 and 120),
  ctc_lpa numeric(5,2) not null check (ctc_lpa >= 0),
  drive_on date not null,
  min_cgpa numeric(3,1) not null default 0 check (min_cgpa between 0 and 10),
  status text not null default 'upcoming' check (status in ('upcoming','ongoing','completed')),
  unique (college_id, id),
  foreign key (college_id, company_id) references placement.companies(college_id, id)
);
create table placement.applications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  drive_id uuid not null,
  student_id uuid not null,
  status text not null default 'applied' check (status in ('applied','shortlisted','offered','rejected')),
  updated_at timestamptz not null default now(),
  unique (drive_id, student_id),
  foreign key (college_id, drive_id) references placement.drives(college_id, id),
  foreign key (college_id, student_id) references sis.students(college_id, id)
);

-- ---------- payments (the gateway feeds this; until then it records what was collected) ----------
create table fin.payments (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  student_id uuid not null,
  ledger_id uuid references fin.fee_ledger(id),
  amount numeric(10,2) not null check (amount > 0),
  method text not null check (method in ('upi','card','netbanking','cash','cheque')),
  reference text,
  status text not null default 'settled' check (status in ('settled','pending','failed','refunded')),
  paid_at timestamptz not null default now(),
  reconciled boolean not null default false,
  reconciled_at timestamptz,
  foreign key (college_id, student_id) references sis.students(college_id, id)
);
create index on fin.payments (college_id, status, reconciled);
create index on fin.payments (student_id);

-- ---------- daily attendance and exam timetable ----------
create table att.sessions (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  offering_id uuid not null,
  held_on date not null,
  taken_by uuid references platform.users(id),
  unique (offering_id, held_on),
  foreign key (college_id, offering_id) references acad.offerings(college_id, id)
);
create table att.marks (
  session_id uuid not null references att.sessions(id),
  college_id uuid not null,
  student_id uuid not null,
  present boolean not null,
  primary key (session_id, student_id),
  foreign key (college_id, student_id) references sis.students(college_id, id)
);
create table exam.schedule (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  program_id uuid not null,
  course_id uuid not null,
  semester int not null check (semester between 1 and 12),
  exam_on date not null,
  session text not null check (session in ('FN','AN')),
  room text,
  unique (program_id, course_id, exam_on),
  foreign key (college_id, program_id) references acad.programs(college_id, id),
  foreign key (college_id, course_id) references acad.courses(college_id, id)
);

-- ---------- row-level security ----------
do $$ declare t text; begin
  foreach t in array array['transport.routes','transport.stops','hostel.blocks','hostel.rooms','hostel.mess_menu','hostel.complaints',
    'library.books','library.issues','placement.companies','placement.drives','placement.applications','fin.payments','att.sessions','att.marks','exam.schedule'] loop
    execute format('alter table %s enable row level security', t);
    execute format('alter table %s force row level security', t);
    execute format($p$create policy tenant_isolation on %s using (college_id = platform.current_college()) with check (college_id = platform.current_college())$p$, t);
    execute format('grant select, insert, update, delete on %s to erp_app', t);
  end loop;
end $$;

-- ---------- permissions ----------
insert into platform.permissions(code, description) values
  ('fees.manage','Record fee payments and waivers'),
  ('payments.read','View payments and reconciliation'), ('payments.manage','Reconcile and refund payments'),
  ('attendance.read','View attendance'), ('attendance.manage','Take attendance'),
  ('exams.read','View results and exam schedules'), ('exams.manage','Schedule exams'),
  ('transport.read','View routes and riders'), ('transport.manage','Manage routes and vehicles'),
  ('hostel.read','View rooms and mess'), ('hostel.manage','Manage rooms, mess and complaints'),
  ('library.read','View the catalogue and issues'), ('library.manage','Issue and return books'),
  ('placements.read','View companies and drives'), ('placements.manage','Manage drives and offers');
insert into platform.role_template_permissions values
  ('principal_admin','fees.manage'),('principal_admin','payments.read'),('principal_admin','payments.manage'),
  ('principal_admin','attendance.read'),('principal_admin','attendance.manage'),('principal_admin','exams.read'),('principal_admin','exams.manage'),
  ('principal_admin','transport.read'),('principal_admin','transport.manage'),('principal_admin','hostel.read'),('principal_admin','hostel.manage'),
  ('principal_admin','library.read'),('principal_admin','library.manage'),('principal_admin','placements.read'),('principal_admin','placements.manage'),
  ('accountant','fees.manage'),('accountant','payments.read'),('accountant','payments.manage'),
  ('registrar','attendance.read'),('registrar','exams.read'),('registrar','exams.manage'),('registrar','transport.read'),('registrar','hostel.read'),
  ('registrar','library.read'),('registrar','placements.read'),
  ('hod','attendance.read'),('hod','attendance.manage'),('hod','exams.read'),('hod','placements.read'),
  ('faculty','attendance.read'),('faculty','attendance.manage'),('faculty','exams.read'),
  ('librarian','library.read'),('librarian','library.manage'),
  ('office_staff','transport.read'),('office_staff','hostel.read'),('office_staff','library.read'),
  ('pe_coordinator','attendance.read')
  on conflict do nothing;
insert into platform.role_permissions(college_id, role_id, permission_code)
  select r.college_id, r.id, tp.permission_code
  from platform.roles r join platform.role_template_permissions tp on tp.template_code = r.code
  where tp.permission_code in ('fees.manage','payments.read','payments.manage','attendance.read','attendance.manage','exams.read','exams.manage','transport.read','transport.manage',
    'hostel.read','hostel.manage','library.read','library.manage','placements.read','placements.manage')
  on conflict do nothing;
