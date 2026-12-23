// The product map. One entry per module; the shell, sidebar and module pages are all driven from this.
// status: live = usable screens; backend = engine built and tested, screens not yet; planned = not started.

export type ModuleStatus = 'live' | 'backend' | 'planned';

export interface ErpModule {
  id: string;
  /** Other address prefixes that belong to this module, so its tab stays lit on them. */
  paths?: readonly string[];
  name: string;
  area: string;
  status: ModuleStatus;
  href: string;
  summary: string;
  scope: readonly string[];
}

const planned = (id: string) => `/app/m/${id}`;

export const MODULES: readonly ErpModule[] = [
  // ---- Administration ----
  { id: 'people', name: 'People and access', area: 'Administration', status: 'live', href: '/app/members',
    summary: 'Who can sign in, and what each person is allowed to do.',
    scope: ['Invite staff, students and parents by email', 'Roles and permissions per college', 'Suspend or remove access', 'Full audit trail of changes'] },
  { id: 'communication', name: 'Communication hub', area: 'Administration', status: 'planned', href: planned('communication'),
    summary: 'Circulars, notices and conversations with parents.',
    scope: ['Circulars and notice board', 'Parent-teacher meeting scheduling', 'Messaging inbox'] },
  { id: 'integrations', name: 'Integrations', area: 'Administration', status: 'planned', href: planned('integrations'),
    summary: 'Connections to payment gateways, devices and national systems.',
    scope: ['Payment gateways', 'Biometric and attendance devices', 'Google and Microsoft workspaces', 'Government and academic IDs such as APAAR/ABC (requirements to be confirmed)'] },

  // ---- Admissions and students ----
  { id: 'admissions', name: 'Admissions and enquiries', area: 'Admissions and students', status: 'live', href: '/app/admissions',
    summary: 'From first enquiry to confirmed seat.',
    scope: ['Lead capture and online application', 'Seat tracking by program', 'Document verification', 'Online payment of admission fees'] },
  { id: 'students', name: 'Student records', area: 'Admissions and students', status: 'live', href: '/app/students',
    summary: 'The single record for every student, from admission to alumni.',
    scope: ['Profile, guardians and academic history', 'Portfolio: skills, projects, achievements and credentials', 'Digital ID card in the student profile', 'Certificates', 'Full lifecycle timeline'] },
  { id: 'student-services', name: 'Student services', area: 'Admissions and students', status: 'planned', href: planned('student-services'),
    summary: 'Everything a student asks the college for.',
    scope: ['Certificate and bonafide requests', 'Feedback and surveys', 'Scholarship tracking', 'Co-curricular log (NSS, NCC, sports)'] },

  // ---- Academics ----
  { id: 'academics', name: 'Academic management', area: 'Academics', status: 'live', href: '/app/academics',
    summary: 'Programs, courses and the timetable.',
    scope: ['Programs, regulations and credit system', 'Syllabus and course allocation', 'Auto-generated timetable', 'Lesson plans'] },
  { id: 'attendance', name: 'Attendance', area: 'Academics', status: 'live', href: '/app/attendance',
    summary: 'Know who was in class, and tell parents when it matters.',
    scope: ['Manual, QR, biometric and face-recognition capture', 'Leave and on-duty handling', 'Shortage alerts to parents', 'Geo-fencing'] },
  { id: 'exams', name: 'Examinations and results', area: 'Academics', status: 'live', href: '/app/exams',
    summary: 'Schedules, marks and transcripts.',
    scope: ['Scheduling and seating plans', 'Mark entry on a permanent log', 'Grading, GPA and CGPA', 'Revaluation, backlogs and transcripts'] },
  { id: 'obe', name: 'Outcome-based education', area: 'Academics', status: 'planned', href: planned('obe'),
    summary: 'Course, program and specific outcomes, measured.',
    scope: ['CO-PO-PSO mapping', 'Attainment calculation', 'Curriculum mapping'] },
  { id: 'reports', name: 'University and accreditation reports', area: 'Academics', status: 'live', href: '/app/reports',
    summary: 'The yearly reports a college files with its university and with NAAC, prepared from the records Campus OS already holds.',
    scope: ['Annual report to the affiliating university', 'Affiliation return: faculty, library, laboratories, building', 'NAAC AQAR by criterion', 'Deadline calendar, review and approval, frozen copy of what was filed'] },
  { id: 'lms', name: 'Learning management', area: 'Academics', status: 'planned', href: planned('lms'),
    summary: 'Course content, assignments and quizzes.',
    scope: ['Content and digital repository', 'Assignments and quizzes', 'Live classes', 'Adaptive learning (later)'] },
  { id: 'research', name: 'Research and projects', area: 'Academics', status: 'planned', href: planned('research'),
    summary: 'The research a college produces.',
    scope: ['Projects, patents and grants', 'Publications', 'Faculty development records'] },

  // ---- Finance ----
  { id: 'finance', name: 'Finance', area: 'Finance', status: 'live', href: '/app/fees', paths: ['/app/fees', '/app/payments', '/app/expenses'],
    summary: 'Money in and money out: what students pay, and what the college spends.',
    scope: ['Fee structures, collection, receipts and defaulters', 'Online payments and matching them to the ledger', 'Expenses with quotation or bill, approval and payment', 'Vendors, department budgets and a second approval above a limit', 'Salary structures, payroll and payslips'] },
  { id: 'accounts', name: 'Accounts and ledger', area: 'Finance', status: 'planned', href: planned('accounts'),
    summary: 'Double-entry books for the college.',
    scope: ['General ledger and vouchers', 'Budgets and vendor payments', 'GST and TDS'] },
  { id: 'inventory', name: 'Inventory, purchase and assets', area: 'Finance', status: 'planned', href: planned('inventory'),
    summary: 'What the college buys, stores and owns.',
    scope: ['Purchase requests and vendors', 'Stores', 'Asset tagging and maintenance'] },

  // ---- Staff ----
  { id: 'hr', name: 'Faculty management', area: 'Staff', status: 'live', href: '/app/hr',
    summary: 'Faculty by department: profiles, workload, timetable, attendance and performance.',
    scope: ['Department-wise faculty with profiles (available)', 'Subjects, workload, timetable and substitutions (available)', 'Staff attendance and performance (available)', 'Add and edit staff, recruitment, self-service (next)'] },
  { id: 'leave', name: 'Staff leave', area: 'Staff', status: 'planned', href: planned('leave'),
    summary: 'Leave requests that route through approvals.',
    scope: ['Leave policies and balances', 'Approval through your chain', 'Substitute arrangements'] },
  { id: 'appraisal', name: 'Appraisal', area: 'Staff', status: 'planned', href: planned('appraisal'),
    summary: 'Yearly review cycles.',
    scope: ['Review cycles and forms', 'Academic performance indicator scoring'] },

  // ---- Campus ----
  { id: 'transport', name: 'Transport', area: 'Campus', status: 'live', href: '/app/transport',
    summary: 'Buses, routes and who rides them.',
    scope: ['Routes, stops, vehicles and drivers', 'Live GPS and parent alerts', 'Fee linking', 'Maintenance and document expiry reminders'] },
  { id: 'hostel', name: 'Hostel and mess', area: 'Campus', status: 'live', href: '/app/hostel',
    summary: 'Rooms, mess and hostel fees.',
    scope: ['Room allotment and check-in/out', 'Visitor log', 'Mess menu and complaints', 'Hostel fees'] },
  { id: 'library', name: 'Library', area: 'Campus', status: 'live', href: '/app/library',
    summary: 'Books, issues and returns.',
    scope: ['Cataloging and online catalog', 'Issue, return and fines', 'Digital resources', 'RFID'] },
  { id: 'front-desk', name: 'Front desk and visitors', area: 'Campus', status: 'planned', href: planned('front-desk'),
    summary: 'Who comes in and out.',
    scope: ['Visitor management', 'Gate passes', 'Enquiries and dispatch'] },
  { id: 'events', name: 'Events and clubs', area: 'Campus', status: 'planned', href: planned('events'),
    summary: 'Student life outside the classroom.',
    scope: ['Clubs and events', 'Registrations', 'Budgets'] },

  // ---- Careers and community ----
  { id: 'placements', name: 'Training and placements', area: 'Careers and community', status: 'live', href: '/app/placements',
    summary: 'Companies, drives and offers.',
    scope: ['Company registration and eligibility rules', 'Drives, shortlisting and offers', 'Placement statistics', 'Skill-gap analysis (with the Capabilio portal)'] },
  { id: 'alumni', name: 'Alumni', area: 'Careers and community', status: 'planned', href: planned('alumni'),
    summary: 'Staying in touch after graduation.',
    scope: ['Directory and events', 'Mentoring', 'Donations'] },
  { id: 'committees', name: 'Committees and compliance', area: 'Careers and community', status: 'planned', href: planned('committees'),
    summary: 'Anti-ragging, IQAC, grievance and women’s cell.',
    scope: ['Members, meetings and minutes', 'Action tracking', 'Anonymous complaint workflows'] },

  // ---- Insights ----
  { id: 'analytics', name: 'Analytics and AI', area: 'Insights', status: 'planned', href: planned('analytics'),
    summary: 'What the data says, in plain language.',
    scope: ['Management dashboards', 'Dropout-risk and performance forecasting', 'Placement prediction', 'Ask questions in plain English'] },
];

export interface ModulePage { label: string; href?: string; needs?: string; group?: string } // no href = planned page

const P = (...labels: string[]): ModulePage[] => labels.map((label) => ({ label }));

/** Sidebar pages inside each module. Pages without an href are not built yet and are shown as planned. */
export const MODULE_PAGES: Record<string, ModulePage[]> = {
  people: [{ label: 'Overview', href: '/app/members' }, { label: 'People and add someone', href: '/app/members/manage' }, { label: 'Roles and permissions', href: '/app/members/roles' }, { label: 'Approval chains', href: '/app/members/approvals', needs: 'workflow.manage' }, ...P('Audit log')],
  communication: P('Circulars', 'Notice board', 'Meetings', 'Inbox'),
  integrations: P('Payment gateways', 'Devices', 'Workspaces', 'Government IDs'),
  admissions: [
    { label: 'Overview', href: '/app/admissions' }, { label: 'Applications', href: '/app/admissions/applications' },
    { label: 'New application', href: '/app/admissions/new' },
    { label: 'Programs and seats', href: '/app/admissions/setup' }, ...P('Enquiries', 'Online application form'),
  ],
  students: [{ label: 'Overview', href: '/app/students' }, { label: 'All students', href: '/app/students/list' }, ...P('Certificates')],
  'student-services': P('Requests', 'Feedback', 'Scholarships', 'Co-curricular log'),
  academics: [
    { label: 'Overview', href: '/app/academics' }, { label: 'Programs and streams', href: '/app/academics/programs' }, { label: 'Courses', href: '/app/academics/courses', needs: 'acad.manage' }, { label: 'Curriculum', href: '/app/academics/curriculum', needs: 'acad.manage' },
    { label: 'Classes', href: '/app/academics/classes' }, { label: 'Timetable', href: '/app/academics/timetable' }, { label: 'Rules and formulas', href: '/app/academics/rules', needs: 'rules.manage' }, ...P('Academic calendar', 'Lesson plans'),
  ],
  attendance: [{ label: 'Live board', href: '/app/attendance' }, { label: 'My classes', href: '/app/attendance/mine' }, { label: 'Shortage list', href: '/app/attendance/shortage' }, { label: 'Insights', href: '/app/attendance/insights' }, { label: 'Leave and on-duty', href: '/app/attendance/leave' }],
  exams: [{ label: 'Overview', href: '/app/exams' }, { label: 'Results', href: '/app/exams/results' }, { label: 'Enter marks', href: '/app/exams/marks', needs: 'exams.enter' }, { label: 'Review marks', href: '/app/exams/review', needs: 'exams.approve' }, { label: 'Exam schedule', href: '/app/exams/schedule' }, ...P('Revaluation')],
  obe: P('Outcome mapping', 'Attainment'),
  reports: [{ label: 'Calendar and filings', href: '/app/reports' }, { label: 'All filings', href: '/app/reports/filings' }],
  lms: P('Courses', 'Assignments', 'Quizzes', 'Live classes'),
  research: P('Projects', 'Publications', 'Patents and grants'),
  finance: [
    { label: 'Fees overview', href: '/app/fees', group: 'Students pay' }, { label: 'Collect fees', href: '/app/fees/collect', group: 'Students pay' }, { label: 'Defaulters', href: '/app/fees/defaulters', group: 'Students pay' }, { label: 'Fee plans', href: '/app/fees/plans', group: 'Students pay' },
    { label: 'Online payments', href: '/app/payments', needs: 'payments.read', group: 'Students pay' }, { label: 'Transactions and matching', href: '/app/payments/transactions', needs: 'payments.read', group: 'Students pay' },
    { label: 'Expenses and reports', href: '/app/expenses', group: 'College spends' }, { label: 'My expenses', href: '/app/expenses?mine=1', group: 'College spends' },
    { label: 'Raise an expense', href: '/app/expenses/new', needs: 'expenses.request', group: 'College spends' }, { label: 'Vendors', href: '/app/expenses/vendors', needs: 'expenses.read', group: 'College spends' },
    { label: 'Budgets and rules', href: '/app/expenses/budgets', needs: 'expenses.read', group: 'College spends' }, { label: 'Payroll', href: '/app/expenses/payroll', needs: 'payroll.manage', group: 'College spends' },
    { label: 'My payslips', href: '/app/expenses/payroll/mine', group: 'College spends' },
    { label: 'Daybook and ledgers', href: '/app/expenses/books', needs: 'expenses.read', group: 'Accounts' }, ...P('Scholarships', 'Payment gateway'),
  ],
  accounts: P('Ledger', 'Vouchers', 'Budgets', 'Reports'),
  inventory: P('Purchase requests', 'Stores', 'Assets', 'Vendors'),
  hr: [{ label: 'Dashboard and departments', href: '/app/hr' }, { label: 'Staff directory', href: '/app/hr/staff' }, { label: 'Add a person', href: '/app/members/manage#add', needs: 'platform.members_write' }, ...P('Recruitment')],
  leave: P('Requests', 'Balances', 'Policies'),
  appraisal: P('Cycles', 'Forms', 'Results'),
  transport: [{ label: 'Routes and buses', href: '/app/transport' }, { label: 'Bus fee plans', href: '/app/fees/plans', needs: 'fees.read' }, ...P('Live tracking')],
  hostel: [{ label: 'Blocks and rooms', href: '/app/hostel' }, { label: 'Mess menu', href: '/app/hostel/mess' }, { label: 'Complaints', href: '/app/hostel/complaints' }, { label: 'Hostel fee plans', href: '/app/fees/plans', needs: 'fees.read' }, ...P('Visitor log')],
  library: [{ label: 'Overview', href: '/app/library' }, { label: 'Catalogue', href: '/app/library/catalogue' }, { label: 'Issue and return', href: '/app/library/issues' }, ...P('Digital resources')],
  'front-desk': P('Visitors', 'Gate passes', 'Dispatch'),
  events: P('Clubs', 'Events', 'Registrations'),
  placements: [{ label: 'Overview', href: '/app/placements' }, { label: 'Drives', href: '/app/placements/drives' }, ...P('Offer letters', 'Skill-gap analysis')],
  alumni: P('Directory', 'Events', 'Donations'),
  committees: P('Committees', 'Meetings', 'Complaints'),
  analytics: P('Dashboards', 'Risk alerts', 'Ask a question'),
};

export function pagesOf(id: string): ModulePage[] {
  return MODULE_PAGES[id] ?? [];
}

export const AREAS: readonly string[] = [...new Set(MODULES.map((m) => m.area))];

export function modulesByArea(): { area: string; modules: ErpModule[] }[] {
  return AREAS.map((area) => ({ area, modules: MODULES.filter((m) => m.area === area) }));
}

export const STATUS_LABEL: Record<ModuleStatus, string> = {
  live: 'Available',
  backend: 'Engine ready',
  planned: 'Planned',
};

export function countByStatus(): Record<ModuleStatus, number> {
  return MODULES.reduce(
    (acc, m) => ({ ...acc, [m.status]: acc[m.status] + 1 }),
    { live: 0, backend: 0, planned: 0 } as Record<ModuleStatus, number>,
  );
}

/** The permission that opens each module. A person sees a module only if they hold at least one of these. */
export const MODULE_NEEDS: Record<string, readonly string[]> = {
  people: ['platform.members_read'],
  admissions: ['admissions.read'], students: ['students.read'], academics: ['acad.read'], attendance: ['attendance.read', 'attendance.manage'], exams: ['exams.read'],
  finance: ['fees.read', 'payments.read', 'expenses.request', 'expenses.read', 'expenses.approve', 'expenses.pay', 'expenses.final'], hr: ['hr.read'], reports: ['reports.read'], transport: ['transport.read'], hostel: ['hostel.read'], library: ['library.read'], placements: ['placements.read'],
};

/** Built modules the person may open, in the order the product map lists them. Modules not built yet are never listed here. */
export const moduleOfPath = (path: string): ErpModule | undefined => MODULES.find((m) => (m.paths ?? [m.href]).some((p) => path === p || path.startsWith(`${p}/`)));

export function modulesFor(permissions: ReadonlySet<string>): ErpModule[] {
  return MODULES.filter((m) => m.status !== 'planned' && (MODULE_NEEDS[m.id] ?? []).some((p) => permissions.has(p)));
}
