import { Megaphone, MessagesSquare, Award, BedDouble, Bell, Boxes, FlaskConical, Plug, Scale, Trophy, BookOpen, Briefcase, Bus, CalendarCheck, ClipboardList, GraduationCap, IdCard, Landmark, Library, School, UserPlus, Users, type LucideIcon } from "lucide-react";

// Campus OS modules, read from the ERP schemas in the same database. Every SQL takes $1 = college id.
// A module's views are its pages (the sidebar). Read-only for now: writes arrive module by module.
export interface Col { key: string; label: string }
export interface View { key: string; label: string; sql: string; columns: Col[]; empty?: string; /** a page of its own (a form) instead of a table */ href?: string; /** a button next to the page title, for creating a record */ action?: { label: string; href: string }; /** a purpose-built page rendered by the module route instead of a table */ custom?: boolean; /** capabilities not built yet: the page lists them instead of a table */ planned?: string[] }
export interface CampusModule {
  key: string; label: string; blurb: string; icon: LucideIcon;
  stats: { label: string; sql: string }[]; views: View[]; planned?: boolean;
}

const c = (key: string, label = key): Col => ({ key, label });
const roll = c("roll_no", "Roll no.");
const who = c("full_name", "Name");

export const CAMPUS_MODULES: CampusModule[] = [
  {
    key: "admissions", label: "Admissions", icon: UserPlus, blurb: "Enquiries, new admissions and seats for the intake.",
    stats: [
      { label: "Open enquiries", sql: "select count(*) v from adm.enquiries where college_id=$1 and status in ('new','followed_up')" },
      { label: "Admitted", sql: "select count(*) v from adm.applications where college_id=$1 and status in ('admitted','enrolled')" },
      { label: "Seats planned", sql: "select coalesce(sum(seats),0) v from adm.seat_matrix where college_id=$1" },
    ],
    views: [
      { key: "new", label: "New admission", href: "/org/campus/admissions/new", sql: "", columns: [] },
      { key: "enquiries", label: "Enquiries", custom: true, sql: "", columns: [] },
      { key: "seats", label: "Seats and allotment", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "students", label: "Students", icon: GraduationCap, blurb: "One record per student, from admission to alumni.",
    stats: [],
    views: [
      { key: "list", label: "Directory", custom: true, sql: "", columns: [] },
      { key: "guardians", label: "Parents and guardians",
        sql: `select s.id sid, s.full_name student, g.name, g.relation, g.email from sis.guardians g join sis.students s on s.id=g.student_id where g.college_id=$1 order by s.full_name limit 2000`,
        columns: [c("student", "Student"), c("name", "Guardian"), c("relation", "Relation"), c("email", "Email")] },
    ],
  },
  {
    key: "people", label: "People", icon: Users, blurb: "Campus OS logins, invitations, roles, and module-level permissions.",
    stats: [
      { label: "Logins", sql: "select count(*) v from platform.memberships where college_id=$1 and status='active'" },
      { label: "Roles", sql: "select count(*) v from platform.roles where college_id=$1" },
      { label: "Staff", sql: "select count(*) v from hr.staff where college_id=$1" },
      { label: "Students", sql: "select count(*) v from sis.students where college_id=$1" },
    ],
    views: [
      { key: "new", label: "Add a staff member", href: "/org/campus/people/new", sql: "", columns: [] },
      { key: "import", label: "Import data", href: "/org/campus/import", sql: "", columns: [] },
      { key: "members", label: "Directory", custom: true, sql: "", columns: [] },
      { key: "roles", label: "Roles", custom: true, sql: "", columns: [] },
      { key: "activity", label: "Activity", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "community", label: "Community", icon: MessagesSquare, blurb: "Posts, groups and reports from students and staff.",
    stats: [
      { label: "Posts", sql: "select count(*) v from social.posts where college_id=$1 and removed_at is null" },
      { label: "Groups", sql: "select count(*) v from social.groups where college_id=$1 and not archived" },
      { label: "Open reports", sql: "select count(*) v from social.reports where college_id=$1 and resolved_at is null" },
    ],
    views: [
      { key: "moderation", label: "Moderation", custom: true, sql: "", columns: [] },
      { key: "groups", label: "Groups", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "faculty", label: "Faculty and staff", icon: IdCard, blurb: "The people who teach and run the college, department by department.",
    stats: [],
    views: [
      { key: "directory", label: "Staff room", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "academics", label: "Academics", icon: BookOpen, blurb: "Departments, programmes, courses, curriculum and the timetable.",
    stats: [
      { label: "Departments", sql: "select count(*) v from acad.departments where college_id=$1" },
      { label: "Programmes", sql: "select count(*) v from acad.programs where college_id=$1" },
      { label: "Courses", sql: "select count(*) v from acad.courses where college_id=$1" },
      { label: "Sections", sql: "select count(*) v from acad.sections where college_id=$1" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "departments", label: "Departments", custom: true, sql: "", columns: [] },
      { key: "programs", label: "Programmes", custom: true, sql: "", columns: [] },
      { key: "courses", label: "Courses", custom: true, sql: "", columns: [] },
      { key: "curriculum", label: "Curriculum", custom: true, sql: "", columns: [] },
      { key: "sections", label: "Classes", custom: true, sql: "", columns: [] },
      { key: "timetable", label: "Timetable", custom: true, sql: "", columns: [] },
      { key: "exams", label: "Exams & invigilation", custom: true, sql: "", columns: [] },
      { key: "calendar", label: "Academic calendar", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "attendance", label: "Attendance", icon: CalendarCheck, blurb: "Live overview dashboard, class timetable attendance, staff login/logout tracking, and shortage monitoring.",
    stats: [
      { label: "Overall attendance %", sql: "select round(100.0*sum(classes_attended)/nullif(sum(classes_held),0),1) v from att.course_attendance where college_id=$1" },
      { label: "Below threshold", sql: "select count(*) v from (select student_id from att.course_attendance where college_id=$1 group by student_id having 100.0*sum(classes_attended)/nullif(sum(classes_held),0) < 75) x" },
      { label: "Timetable slots", sql: "select count(*) v from acad.timetable_slots where college_id=$1" },
      { label: "Staff active", sql: "select count(*) v from hr.staff where college_id=$1 and status<>'resigned'" },
    ],
    views: [
      { key: "overview", label: "Overview dashboard", custom: true, sql: "", columns: [] },
      { key: "timetable", label: "Class timetable", custom: true, sql: "", columns: [] },
      { key: "staff", label: "Staff attendance", custom: true, sql: "", columns: [] },
      { key: "shortage", label: "Attendance shortage", custom: true, sql: "", columns: [] },
      { key: "programs", label: "By programme", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "results", label: "Results", icon: ClipboardList, blurb: "Semester results, SGPA and toppers.",
    stats: [
      { label: "Students with results", sql: "select count(distinct student_id) v from exam.semester_results where college_id=$1" },
      { label: "Pass %", sql: "select round(100.0*count(*) filter (where result ilike 'pass%')/nullif(count(*),0),1) v from exam.semester_results where college_id=$1" },
      { label: "Average SGPA", sql: "select round(avg(sgpa),2) v from exam.semester_results where college_id=$1" },
      { label: "Subjects failed", sql: "select count(*) v from exam.course_results where college_id=$1 and status='fail'" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "semester", label: "Semester results", custom: true, sql: "", columns: [] },
      { key: "toppers", label: "Toppers", custom: true, sql: "", columns: [] },
      { key: "backlogs", label: "Backlogs", custom: true, sql: "", columns: [] },
      { key: "exams", label: "Exam calendar", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "finance", label: "Finance", icon: Landmark, blurb: "Fees coming in, and expenses, vendors and salaries going out: request, quotation, approval and payment.",
    stats: [
      { label: "Fees collected (₹)", sql: "select coalesce(sum(amount_paid),0) v from fin.fee_ledger where college_id=$1" },
      { label: "Fees outstanding (₹)", sql: "select coalesce(sum(amount_due-amount_paid),0) v from fin.fee_ledger where college_id=$1" },
      { label: "Expenses paid (₹)", sql: "select coalesce(sum(paid_amount),0) v from fin.expenses where college_id=$1 and status='paid'" },
      { label: "Awaiting approval", sql: "select count(*) v from fin.expenses where college_id=$1 and status='submitted'" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "entry", label: "Voucher entry", custom: true, sql: "", columns: [] },
      { key: "vouchers", label: "Daybook", custom: true, sql: "", columns: [] },
      { key: "ledgers", label: "Chart of accounts", custom: true, sql: "", columns: [] },
      { key: "trial", label: "Books and reports", custom: true, sql: "", columns: [] },
      { key: "ledger", label: "Fee dues", sql: `select s.id sid, s.roll_no, s.full_name, l.fee_type, l.amount_due, l.amount_paid, l.due_on, l.status from fin.fee_ledger l join sis.students s on s.id=l.student_id where l.college_id=$1 and l.amount_due>l.amount_paid order by l.due_on limit 2000`,
        columns: [roll, who, c("fee_type", "Fee"), c("amount_due", "Due"), c("amount_paid", "Paid"), c("due_on", "Due on"), c("status", "Status")] },
      { key: "payments", label: "Fee payments received", sql: `select s.id sid, s.roll_no, s.full_name, p.amount, p.method, p.reference, p.status, p.paid_at from fin.payments p join sis.students s on s.id=p.student_id where p.college_id=$1 order by p.paid_at desc limit 2000`,
        columns: [roll, who, c("amount", "Amount"), c("method", "Method"), c("reference", "Reference"), c("status", "Status"), c("paid_at", "Paid")] },
      { key: "expenses", label: "Expenses", action: { label: "New expense", href: "/org/campus/finance/expenses/new" }, sql: `select e.id xid, e.expense_no, e.title, e.category, u.full_name requested_by, e.vendor, e.estimated_amount, e.approved_amount, e.paid_amount, e.status, e.created_at from fin.expenses e join platform.users u on u.id=e.requested_by where e.college_id=$1 order by e.created_at desc limit 2000`,
        columns: [c("expense_no", "No."), c("title", "Expense"), c("category", "Category"), c("requested_by", "Needed by"), c("vendor", "Vendor"), c("estimated_amount", "Estimate"), c("approved_amount", "Approved"), c("paid_amount", "Paid"), c("status", "Status")], empty: "No expense has been raised yet. Tap New expense to start." },
      { key: "payroll", label: "Salary runs", custom: true, sql: "", columns: [] },
      { key: "salaries", label: "Staff salaries", custom: true, sql: "", columns: [] },
      { key: "budgets", label: "Budgets", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "placements", label: "Training and placements", icon: Briefcase, blurb: "Company visits, department-wise registrations, and selected candidates.",
    stats: [
      { label: "Drives", sql: "select count(*) v from placement.drives where college_id=$1" },
      { label: "Companies", sql: "select count(*) v from placement.companies where college_id=$1" },
      { label: "Registrations", sql: "select count(*) v from placement.applications where college_id=$1" },
      { label: "Selected", sql: "select count(*) v from placement.applications where college_id=$1 and status='offered'" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "drives", label: "Company visits", custom: true, sql: "", columns: [] },
      { key: "registrations", label: "Registrations", custom: true, sql: "", columns: [] },
      { key: "selected", label: "Selected candidates", custom: true, sql: "", columns: [] },
      { key: "companies", label: "Recruiters", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "transport", label: "Transport", icon: Bus, blurb: "Bus routes, vehicles, drivers, and nested stops & riders — click any route card to manage.",
    stats: [{ label: "Routes", sql: "select count(*) v from transport.routes where college_id=$1" }, { label: "Stops", sql: "select count(*) v from transport.stops where college_id=$1" }, { label: "Riders", sql: "select count(*) v from campus.student_services where college_id=$1 and transport='college_bus'" }],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "routes", label: "Routes and vehicles", custom: true, sql: "", columns: [] },
      { key: "new", label: "Add bus or route", href: "/org/campus/transport/new", sql: "", columns: [] },
    ],
  },
  {
    key: "hostel", label: "Hostel", icon: BedDouble, blurb: "Blocks, floor & room allotments, admissions requests, hostel/mess fee alerts, mess menu, timings, and complaints.",
    stats: [{ label: "Blocks", sql: "select count(*) v from hostel.blocks where college_id=$1" }, { label: "Rooms", sql: "select count(*) v from hostel.rooms where college_id=$1" }, { label: "Residents", sql: "select count(*) v from campus.student_services where college_id=$1 and residence='hostel'" }, { label: "Open complaints", sql: "select count(*) v from hostel.complaints where college_id=$1 and status<>'resolved'" }],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "blocks", label: "Blocks", custom: true, sql: "", columns: [] },
      { key: "residents", label: "Residents", custom: true, sql: "", columns: [] },
      { key: "requests", label: "Allotment requests", custom: true, sql: "", columns: [] },
      { key: "fees", label: "Fee dues & alerts", custom: true, sql: "", columns: [] },
      { key: "menu", label: "Mess menu & timings", custom: true, sql: "", columns: [] },
      { key: "complaints", label: "Complaints", custom: true, sql: "", columns: [] },
    ],
  },
  {
    key: "library", label: "Library", icon: Library, blurb: "Books bought, where they are kept, who has them, returns and late fees.",
    stats: [{ label: "Titles", sql: "select count(*) v from library.books where college_id=$1" }, { label: "Copies owned", sql: "select coalesce(sum(copies),0) v from library.books where college_id=$1" }, { label: "Out on issue", sql: "select count(*) v from library.issues where college_id=$1 and returned_on is null" }, { label: "Overdue", sql: "select count(*) v from library.issues where college_id=$1 and returned_on is null and due_on < current_date" }],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "desk", label: "Issue desk", href: "/org/campus/library/desk", sql: "", columns: [] },
      { key: "new", label: "Add books", href: "/org/campus/library/books/new", sql: "", columns: [] },
      { key: "books", label: "Catalogue", custom: true, sql: "", columns: [] },
      { key: "issues", label: "Loans log", custom: true, sql: "", columns: [] },
      { key: "overdue", label: "Overdue", custom: true, sql: "", columns: [] },
      { key: "fines", label: "Fines to collect", custom: true, sql: "", columns: [] },
    ],
  },
  { key: "obe", label: "Accreditation", icon: Award, blurb: "Live NAAC, NBA & NIRF readiness score, audit compliance checks, and university submission CSV packs.",
    stats: [
      { label: "Programmes", sql: "select count(*) v from acad.programs where college_id=$1" },
      { label: "Courses", sql: "select count(*) v from acad.courses where college_id=$1" },
      { label: "Publications", sql: "select count(*) v from campus_ops.publications where college_id=$1" },
      { label: "Patents", sql: "select count(*) v from campus_ops.patents where college_id=$1" },
    ],
    views: [
      { key: "overview", label: "Readiness", custom: true, sql: "", columns: [] },
      { key: "workspace", label: "Fill reports", custom: true, sql: "", columns: [] },
      { key: "preview", label: "Preview and submit", custom: true, sql: "", columns: [] },
      { key: "profile", label: "College profile", custom: true, sql: "", columns: [] },
      { key: "checks", label: "Health checks", custom: true, sql: "", columns: [] },
    ],
  },
  { key: "alumni", label: "Alumni", icon: GraduationCap, blurb: "Alumni directory, events, mentoring links to students, and donations.",
    stats: [
      { label: "Alumni", sql: "select count(*) v from campus_ops.alumni where college_id=$1" },
      { label: "Mentoring", sql: "select count(*) v from campus_ops.alumni_mentoring where college_id=$1 and status='active'" },
      { label: "Events", sql: "select count(*) v from campus_ops.alumni_events where college_id=$1" },
      { label: "Donations (₹)", sql: "select coalesce(sum(amount),0) v from campus_ops.alumni_donations where college_id=$1" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "directory", label: "Directory", custom: true, sql: "", columns: [] },
      { key: "events", label: "Events", custom: true, sql: "", columns: [] },
      { key: "mentoring", label: "Mentoring", custom: true, sql: "", columns: [] },
      { key: "donations", label: "Giving", custom: true, sql: "", columns: [] },
    ],
  },
  { key: "committees", label: "Committees", icon: Scale, blurb: "Anti-ragging, IQAC, grievance, women's cell, discipline, meetings, minutes, and anonymous complaints.",
    stats: [
      { label: "Committees", sql: "select count(*) v from campus_ops.committees where college_id=$1 and active" },
      { label: "Members", sql: "select count(*) v from campus_ops.committee_members where college_id=$1" },
      { label: "Meetings", sql: "select count(*) v from campus_ops.committee_meetings where college_id=$1" },
      { label: "Open cases", sql: "select count(*) v from campus_ops.complaints where college_id=$1 and status in ('open','under_review')" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "committees", label: "Committees", custom: true, sql: "", columns: [] },
      { key: "meetings", label: "Meetings & minutes", custom: true, sql: "", columns: [] },
      { key: "complaints", label: "Complaints", custom: true, sql: "", columns: [] },
    ],
  },
  { key: "campus-life", label: "Student services", icon: Trophy, blurb: "Feedback surveys, grievances, certificates, scholarships, clubs, sports, NSS/NCC, and co-curricular logs.",
    stats: [
      { label: "Open surveys", sql: "select count(*) v from campus_ops.surveys where college_id=$1 and status='open'" },
      { label: "Cert. requests", sql: "select count(*) v from campus_ops.certificate_requests where college_id=$1 and status in ('requested','processing')" },
      { label: "Scholarships", sql: "select count(*) v from campus_ops.scholarships where college_id=$1" },
      { label: "Clubs & units", sql: "select count(*) v from campus_ops.clubs where college_id=$1" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "services", label: "Surveys & grievances", custom: true, sql: "", columns: [] },
      { key: "certificates", label: "Certificates", custom: true, sql: "", columns: [] },
      { key: "scholarships", label: "Scholarships", custom: true, sql: "", columns: [] },
      { key: "clubs", label: "Clubs, sports & NSS", custom: true, sql: "", columns: [] },
      { key: "cocurricular", label: "Co-curricular log", custom: true, sql: "", columns: [] },
    ],
  },
  { key: "inventory", label: "Inventory & assets", icon: Boxes, blurb: "Proof-verified purchase requests, vendor quotations for management review, stores, QR-tagged assets, and maintenance.",
    stats: [
      { label: "Purchase reqs", sql: "select count(*) v from campus_ops.purchase_requests where college_id=$1 and status in ('requested','approved','ordered')" },
      { label: "Pending quotes", sql: "select count(*) v from campus_ops.vendor_quotations where college_id=$1 and status='pending'" },
      { label: "Assets tagged", sql: "select count(*) v from campus_ops.assets where college_id=$1" },
      { label: "Proofs stored", sql: "select count(*) v from campus_ops.inventory_proofs where college_id=$1" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "requests", label: "Purchase requests", custom: true, sql: "", columns: [] },
      { key: "vendors", label: "Vendors & quotations", custom: true, sql: "", columns: [] },
      { key: "stores", label: "Stores & stock", custom: true, sql: "", columns: [] },
      { key: "assets", label: "Assets", custom: true, sql: "", columns: [] },
      { key: "maintenance", label: "Maintenance", custom: true, sql: "", columns: [] },
    ],
  },
  { key: "front-desk", label: "Front desk", icon: Bell, blurb: "Digital QR gate passes, security gate desk, visitors, circulars, PTMs with parent SMS, and targeted messaging inbox.",
    stats: [
      { label: "Visitors in", sql: "select count(*) v from campus_ops.visitors where college_id=$1 and checked_out_at is null" },
      { label: "Active passes", sql: "select count(*) v from campus_ops.gate_passes where college_id=$1 and status in ('issued','exited')" },
      { label: "Circulars", sql: "select count(*) v from campus_ops.circulars where college_id=$1" },
      { label: "Upcoming PTMs", sql: "select count(*) v from campus_ops.ptm_meetings where college_id=$1 and status='scheduled'" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "visitors", label: "Visitors", custom: true, sql: "", columns: [] },
      { key: "passes", label: "Gate passes", custom: true, sql: "", columns: [] },
      { key: "security", label: "Security gate", custom: true, sql: "", columns: [] },
      { key: "circulars", label: "Circulars & notices", custom: true, sql: "", columns: [] },
      { key: "ptm", label: "Parent-teacher meets", custom: true, sql: "", columns: [] },
      { key: "inbox", label: "Messaging inbox", custom: true, sql: "", columns: [] },
    ],
  },
  { key: "research", label: "Research & projects", icon: FlaskConical, blurb: "Faculty and student research projects, patents, grants, and publications.",
    stats: [
      { label: "Projects", sql: "select count(*) v from campus_ops.research_projects where college_id=$1" },
      { label: "Patents", sql: "select count(*) v from campus_ops.patents where college_id=$1" },
      { label: "Grants (₹)", sql: "select coalesce(sum(amount),0) v from campus_ops.grants where college_id=$1" },
      { label: "Publications", sql: "select count(*) v from campus_ops.publications where college_id=$1" },
    ],
    views: [
      { key: "overview", label: "Overview", custom: true, sql: "", columns: [] },
      { key: "projects", label: "Projects", custom: true, sql: "", columns: [] },
      { key: "patents", label: "Patents", custom: true, sql: "", columns: [] },
      { key: "grants", label: "Grants", custom: true, sql: "", columns: [] },
      { key: "publications", label: "Publications", custom: true, sql: "", columns: [] },
    ],
  },
  { key: "integrations", label: "Integrations", icon: Plug, blurb: "Payment gateways, biometric devices, APAAR/ABC IDs, Google/Microsoft workspaces, and Capabilio portal.",
    stats: [
      { label: "Configured", sql: "select count(*) v from campus_ops.integrations where college_id=$1 and status in ('connected','sandbox')" },
      { label: "Pending verify", sql: "select count(*) v from campus_ops.integrations where college_id=$1 and status='pending_verification'" },
    ],
    views: [
      { key: "connections", label: "Connections", custom: true, sql: "", columns: [] },
    ],
  },
];

// College profile is the existing social page, so it links out rather than reading ERP tables.
export const CAMPUS_NAV: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Home", href: "/org/campus", icon: School },
  ...CAMPUS_MODULES.filter((m) => !m.planned && m.key !== "library" && m.key !== "hostel" && m.key !== "transport").map((m) => ({ label: m.label, href: `/org/campus/${m.key}`, icon: m.icon })),
  ...CAMPUS_MODULES.filter((m) => ["transport", "hostel", "library"].includes(m.key)).map((m) => ({ label: m.label, href: `/org/campus/${m.key}`, icon: m.icon })),
  { label: "Public page", href: "/org/campus/public", icon: Megaphone },
];

export const moduleByKey = (k: string) => CAMPUS_MODULES.find((m) => m.key === k);
