import type { Metrics } from "./metrics";

export type Framework = "naac" | "nba" | "nirf" | "university";
export interface Item { key: string; label: string; hint?: string; long?: boolean; /** Read from the college's own records when present. */ auto?: (m: Metrics) => string | null; link?: { label: string; href: string } }
export interface Section { id: string; title: string; blurb: string; items: Item[] }
export interface Template { id: Framework; code: string; name: string; body: string; audience: string; sections: Section[] }

const pct = (v: number | null) => (v == null ? null : `${v}%`);
const num = (v: number) => (v > 0 ? v.toLocaleString("en-IN") : null);
const ratio = (m: Metrics) => (m.faculty > 0 && m.students > 0 ? `${(m.students / m.faculty).toFixed(1)} : 1` : null);
const phdPct = (m: Metrics) => (m.faculty > 0 ? `${Math.round((1000 * m.phd) / m.faculty) / 10}%` : null);
const inr = (v: number) => (v > 0 ? `₹${v.toLocaleString("en-IN")}` : null);
const L = (label: string, href: string) => ({ label, href });
const T = (key: string, label: string, hint?: string, long = true): Item => ({ key, label, hint, long });

const naac: Template = { id: "naac", code: "NAAC", name: "Self-Study Report (SSR)", body: "National Assessment and Accreditation Council", audience: "Seven criteria; submitted online with the Quantitative and Qualitative Metrics.", sections: [
  { id: "c1", title: "Criterion 1: Curricular Aspects", blurb: "Curriculum design, flexibility and feedback.", items: [
    { key: "c1_programmes", label: "Programmes offered", auto: (m) => num(m.progs), link: L("Programmes", "/org/campus/academics?v=programs") }, { key: "c1_courses", label: "Courses in the catalogue", auto: (m) => num(m.courses), link: L("Courses", "/org/campus/academics?v=courses") },
    { key: "c1_electives", label: "Elective placements in the curriculum", auto: (m) => (m.curriculum ? `${m.electives} of ${m.curriculum} (${Math.round((100 * m.electives) / m.curriculum)}%)` : null), link: L("Curriculum", "/org/campus/academics?v=curriculum") },
    T("c1_new", "New courses introduced in the last five years", "Name the courses and the year."), T("c1_feedback", "How feedback on the curriculum is collected and used", "Students, teachers, employers and alumni.") ] },
  { id: "c2", title: "Criterion 2: Teaching-Learning and Evaluation", blurb: "Students, teachers and results.", items: [
    { key: "c2_students", label: "Students enrolled", auto: (m) => num(m.students), link: L("Students", "/org/campus/students") }, { key: "c2_ratio", label: "Student to full-time teacher ratio", auto: ratio, link: L("Faculty", "/org/campus/faculty") },
    { key: "c2_phd", label: "Teachers with a Ph.D.", auto: (m) => (m.faculty ? `${m.phd} of ${m.faculty} (${phdPct(m)})` : null), link: L("Faculty", "/org/campus/faculty") }, { key: "c2_pass", label: "Pass percentage", auto: (m) => pct(m.passPct), link: L("Results", "/org/campus/results") },
    { key: "c2_att", label: "Average attendance", auto: (m) => pct(m.attPct), link: L("Attendance", "/org/campus/attendance") }, { key: "c2_mentor", label: "Mentoring links between alumni and students", auto: (m) => num(m.mentoring), link: L("Alumni", "/org/campus/alumni") },
    T("c2_reserved", "Admissions of reserved categories", "As per the state's reservation policy."), T("c2_slow", "Support for slow and advanced learners") ] },
  { id: "c3", title: "Criterion 3: Research, Innovations and Extension", blurb: "Research output and outreach.", items: [
    { key: "c3_pubs", label: "Research publications", auto: (m) => num(m.pubs), link: L("Research", "/org/campus/research") }, { key: "c3_patents", label: "Patents filed or granted", auto: (m) => num(m.patents), link: L("Research", "/org/campus/research") },
    { key: "c3_projects", label: "Research projects", auto: (m) => num(m.projects), link: L("Research", "/org/campus/research") }, { key: "c3_grants", label: "Grants received", auto: (m) => inr(m.grants), link: L("Research", "/org/campus/research") },
    T("c3_extension", "Extension and outreach activities", "Camps, drives, community projects and the students who took part.") ] },
  { id: "c4", title: "Criterion 4: Infrastructure and Learning Resources", blurb: "Facilities that support learning.", items: [
    { key: "c4_books", label: "Books and volumes in the library", auto: (m) => num(m.books), link: L("Library", "/org/campus/library") }, { key: "c4_labs", label: "Laboratory courses taught", auto: (m) => num(m.labs), link: L("Courses", "/org/campus/academics?v=courses") },
    { key: "c4_assets", label: "Assets with photo proof", auto: (m) => (m.assets ? `${m.assetsWithProof} of ${m.assets}` : null), link: L("Inventory", "/org/campus/inventory") },
    T("c4_it", "IT facilities, bandwidth and Wi-Fi coverage"), T("c4_classrooms", "Classrooms and seminar halls with ICT facilities") ] },
  { id: "c5", title: "Criterion 5: Student Support and Progression", blurb: "Scholarships, placements and alumni.", items: [
    { key: "c5_scholar", label: "Scholarships and freeships", auto: (m) => num(m.scholarships), link: L("Students", "/org/campus/students") }, { key: "c5_placed", label: "Placement offers", auto: (m) => num(m.placed), link: L("Placements", "/org/campus/placements") },
    { key: "c5_alumni", label: "Alumni in the directory", auto: (m) => num(m.alumni), link: L("Alumni", "/org/campus/alumni") }, { key: "c5_grievance", label: "Grievance redressal committee active", auto: (m) => (m.committees > 0 ? `${m.committees} committees active` : null), link: L("Committees", "/org/campus/committees") },
    T("c5_higher", "Students progressing to higher education") ] },
  { id: "c6", title: "Criterion 6: Governance, Leadership and Management", blurb: "How the institution is run.", items: [
    { key: "c6_iqac", label: "IQAC meetings held", auto: (m) => num(m.iqacMeetings), link: L("Committees", "/org/campus/committees") }, { key: "c6_comm", label: "Statutory committees active", auto: (m) => num(m.committees), link: L("Committees", "/org/campus/committees") },
    { key: "c6_books", label: "Accounts balanced (debit equals credit)", auto: (m) => (m.voucherDr === 0 && m.voucherCr === 0 ? null : Math.abs(m.voucherDr - m.voucherCr) < 0.01 ? "Yes, balanced" : "No, there is a mismatch"), link: L("Finance", "/org/campus/finance") },
    T("c6_plan", "Strategic and perspective plan"), T("c6_welfare", "Welfare measures for teaching and non-teaching staff") ] },
  { id: "c7", title: "Criterion 7: Institutional Values and Best Practices", blurb: "What makes the institution distinct.", items: [
    T("c7_gender", "Gender equity and safety measures"), T("c7_green", "Environmental and green initiatives"), T("c7_practice1", "Best practice 1", "Title, objective, practice and outcome."), T("c7_practice2", "Best practice 2"), T("c7_distinct", "Institutional distinctiveness") ] },
] };

const nba: Template = { id: "nba", code: "NBA", name: "Self-Assessment Report (SAR)", body: "National Board of Accreditation", audience: "Outcome-based, written one programme at a time.", sections: [
  { id: "s1", title: "1. Vision, Mission and Programme Educational Objectives", blurb: "What the programme stands for.", items: [T("s1_vision", "Institute vision and mission"), T("s1_dept", "Department vision and mission"), T("s1_peo", "Programme Educational Objectives (PEOs)", "Three to five statements, with how they were set and reviewed.")] },
  { id: "s2", title: "2. Programme Curriculum and Teaching-Learning", blurb: "Structure and delivery.", items: [
    { key: "s2_courses", label: "Courses in the catalogue", auto: (m) => num(m.courses), link: L("Courses", "/org/campus/academics?v=courses") }, { key: "s2_labs", label: "Laboratory courses", auto: (m) => num(m.labs), link: L("Courses", "/org/campus/academics?v=courses") },
    { key: "s2_electives", label: "Elective placements", auto: (m) => num(m.electives), link: L("Curriculum", "/org/campus/academics?v=curriculum") }, T("s2_methods", "Teaching-learning methods used beyond lectures") ] },
  { id: "s3", title: "3. Course Outcomes and Programme Outcomes", blurb: "How outcomes are mapped and attained.", items: [T("s3_po", "Programme Outcomes (POs) and Specific Outcomes (PSOs)"), T("s3_map", "How course outcomes map to POs"), T("s3_attain", "Attainment levels and the action taken on gaps")] },
  { id: "s4", title: "4. Students' Performance", blurb: "Intake, results and progression.", items: [
    { key: "s4_students", label: "Students enrolled", auto: (m) => num(m.students), link: L("Students", "/org/campus/students") }, { key: "s4_pass", label: "Pass percentage", auto: (m) => pct(m.passPct), link: L("Results", "/org/campus/results") },
    { key: "s4_sgpa", label: "Average SGPA", auto: (m) => (m.avgSgpa == null ? null : String(m.avgSgpa)), link: L("Results", "/org/campus/results") }, { key: "s4_placed", label: "Placement offers", auto: (m) => num(m.placed), link: L("Placements", "/org/campus/placements") },
    T("s4_higher", "Students who went on to higher studies"), T("s4_pro", "Professional activities and student achievements") ] },
  { id: "s5", title: "5. Faculty Contributions", blurb: "Strength and activity of teachers.", items: [
    { key: "s5_faculty", label: "Teaching faculty", auto: (m) => num(m.faculty), link: L("Faculty", "/org/campus/faculty") }, { key: "s5_ratio", label: "Student to faculty ratio", auto: ratio, link: L("Faculty", "/org/campus/faculty") },
    { key: "s5_phd", label: "Faculty with a Ph.D.", auto: (m) => (m.faculty ? `${m.phd} (${phdPct(m)})` : null), link: L("Faculty", "/org/campus/faculty") }, { key: "s5_pubs", label: "Publications", auto: (m) => num(m.pubs), link: L("Research", "/org/campus/research") },
    { key: "s5_grants", label: "Research funding", auto: (m) => inr(m.grants), link: L("Research", "/org/campus/research") }, T("s5_fdp", "Faculty development programmes attended") ] },
  { id: "s6", title: "6. Facilities and Technical Support", blurb: "Laboratories and learning resources.", items: [{ key: "s6_books", label: "Library volumes", auto: (m) => num(m.books), link: L("Library", "/org/campus/library") }, { key: "s6_assets", label: "Assets with proof", auto: (m) => (m.assets ? `${m.assetsWithProof} of ${m.assets}` : null), link: L("Inventory", "/org/campus/inventory") }, T("s6_labs", "Laboratories: equipment, maintenance and technical staff")] },
  { id: "s7", title: "7. Governance, Institutional Support and Financial Resources", blurb: "Management and money.", items: [{ key: "s7_comm", label: "Committees active", auto: (m) => num(m.committees), link: L("Committees", "/org/campus/committees") }, { key: "s7_iqac", label: "IQAC meetings", auto: (m) => num(m.iqacMeetings), link: L("Committees", "/org/campus/committees") }, T("s7_budget", "Budget and how funds are used")] },
  { id: "s8", title: "8. Continuous Improvement", blurb: "What was fixed since the last visit.", items: [T("s8_prev", "Action taken on the previous accreditation's weaknesses"), T("s8_improve", "Improvements made in the last three years")] },
] };

const nirf: Template = { id: "nirf", code: "NIRF", name: "Data Capturing System (DCS)", body: "National Institutional Ranking Framework", audience: "Five parameters, filled online every year with supporting figures.", sections: [
  { id: "tlr", title: "Teaching, Learning and Resources (TLR)", blurb: "Strength, ratio and resources.", items: [
    { key: "tlr_students", label: "Total student strength", auto: (m) => num(m.students), link: L("Students", "/org/campus/students") }, { key: "tlr_ratio", label: "Student to faculty ratio", auto: ratio, link: L("Faculty", "/org/campus/faculty") },
    { key: "tlr_phd", label: "Faculty with Ph.D.", auto: (m) => (m.faculty ? `${m.phd} of ${m.faculty}` : null), link: L("Faculty", "/org/campus/faculty") }, { key: "tlr_books", label: "Library holdings", auto: (m) => num(m.books), link: L("Library", "/org/campus/library") },
    { key: "tlr_labs", label: "Laboratory courses", auto: (m) => num(m.labs), link: L("Courses", "/org/campus/academics?v=courses") }, T("tlr_spend", "Annual capital and operational expenditure", "From the audited accounts.") ] },
  { id: "rpp", title: "Research and Professional Practice (RPP)", blurb: "Publications, patents and funded work.", items: [
    { key: "rpp_pubs", label: "Publications", auto: (m) => num(m.pubs), link: L("Research", "/org/campus/research") }, { key: "rpp_patents", label: "Patents", auto: (m) => num(m.patents), link: L("Research", "/org/campus/research") },
    { key: "rpp_projects", label: "Sponsored projects", auto: (m) => num(m.projects), link: L("Research", "/org/campus/research") }, { key: "rpp_grants", label: "Research funding received", auto: (m) => inr(m.grants), link: L("Research", "/org/campus/research") }, T("rpp_consult", "Consultancy projects and income") ] },
  { id: "go", title: "Graduation Outcomes (GO)", blurb: "Results, placement and higher studies.", items: [
    { key: "go_pass", label: "Pass percentage", auto: (m) => pct(m.passPct), link: L("Results", "/org/campus/results") }, { key: "go_placed", label: "Placement offers", auto: (m) => num(m.placed), link: L("Placements", "/org/campus/placements") },
    T("go_median", "Median salary of graduates"), T("go_higher", "Students admitted to higher studies") ] },
  { id: "oi", title: "Outreach and Inclusivity (OI)", blurb: "Diversity and facilities for all.", items: [T("oi_region", "Students from other states and countries"), T("oi_women", "Women students and faculty"), T("oi_disabled", "Facilities for differently-abled persons"), { key: "oi_scholar", label: "Scholarships", auto: (m) => num(m.scholarships), link: L("Students", "/org/campus/students") }] },
  { id: "pr", title: "Perception (PR)", blurb: "How others see the institution.", items: [T("pr_peers", "Peer and employer perception, if available"), T("pr_public", "Public perception initiatives")] },
] };

const university: Template = { id: "university", code: "UNIV", name: "University / AICTE Affiliation Report", body: "Affiliating university and AICTE", audience: "Annual affiliation, intake approval and inspection.", sections: [
  { id: "u1", title: "1. Institution details", blurb: "Taken from the college profile.", items: [T("u1_trust", "Sponsoring trust or society", undefined, false), T("u1_land", "Land and built-up area"), T("u1_approval", "AICTE approval and university affiliation numbers")] },
  { id: "u2", title: "2. Academic details", blurb: "Programmes, intake and results.", items: [
    { key: "u2_depts", label: "Departments", auto: (m) => num(m.depts), link: L("Departments", "/org/campus/academics?v=departments") }, { key: "u2_progs", label: "Programmes", auto: (m) => num(m.progs), link: L("Programmes", "/org/campus/academics?v=programs") },
    { key: "u2_students", label: "Students on roll", auto: (m) => num(m.students), link: L("Students", "/org/campus/students") }, { key: "u2_pass", label: "Pass percentage", auto: (m) => pct(m.passPct), link: L("Results", "/org/campus/results") },
    { key: "u2_att", label: "Average attendance", auto: (m) => pct(m.attPct), link: L("Attendance", "/org/campus/attendance") }, { key: "u2_short", label: "Students below 75% attendance", auto: (m) => String(m.below75), link: L("Shortage", "/org/campus/attendance?v=shortage") } ] },
  { id: "u3", title: "3. Faculty details", blurb: "Teaching strength and qualification.", items: [
    { key: "u3_faculty", label: "Teaching faculty", auto: (m) => num(m.faculty), link: L("Faculty", "/org/campus/faculty") }, { key: "u3_ratio", label: "Student to faculty ratio", auto: ratio, link: L("Faculty", "/org/campus/faculty") },
    { key: "u3_phd", label: "Faculty with Ph.D.", auto: (m) => (m.faculty ? `${m.phd} (${phdPct(m)})` : null), link: L("Faculty", "/org/campus/faculty") }, { key: "u3_staff", label: "Non-teaching staff", auto: (m) => num(m.staff), link: L("Faculty", "/org/campus/faculty") } ] },
  { id: "u4", title: "4. Infrastructure", blurb: "Buildings, labs and resources.", items: [{ key: "u4_books", label: "Library volumes", auto: (m) => num(m.books), link: L("Library", "/org/campus/library") }, { key: "u4_labs", label: "Laboratory courses", auto: (m) => num(m.labs), link: L("Courses", "/org/campus/academics?v=courses") }, { key: "u4_bus", label: "Buses with expired papers", auto: (m) => String(m.expiredBus), link: L("Transport", "/org/campus/transport") }, T("u4_fire", "Fire safety, sanitation and drinking-water certificates")] },
  { id: "u5", title: "5. Finance and compliance", blurb: "Fees, accounts and committees.", items: [
    { key: "u5_books", label: "Accounts balanced", auto: (m) => (m.voucherDr === 0 && m.voucherCr === 0 ? null : Math.abs(m.voucherDr - m.voucherCr) < 0.01 ? "Yes, balanced" : "No, there is a mismatch"), link: L("Finance", "/org/campus/finance") },
    { key: "u5_comm", label: "Statutory committees active", auto: (m) => num(m.committees), link: L("Committees", "/org/campus/committees") }, T("u5_fee", "Fee structure approved by the fee regulatory committee"), T("u5_audit", "Latest audited statement")] },
  { id: "u6", title: "6. Declaration", blurb: "Signed by the head of the institution.", items: [T("u6_decl", "Declaration", "I certify that the information given is true to the best of my knowledge.")] },
] };

export const TEMPLATES: Record<Framework, Template> = { naac, nba, nirf, university };
export const FRAMEWORKS = [naac, nba, nirf, university];
export const isFramework = (v: unknown): v is Framework => v === "naac" || v === "nba" || v === "nirf" || v === "university";

export const PROFILE_FIELDS = [
  ["address", "Address"], ["university", "Affiliating university"], ["aishe", "AISHE code"], ["established", "Year of establishment"], ["principal", "Principal"], ["phone", "Phone"], ["email", "Email"], ["website", "Website"],
] as const;
