// The formats colleges must file. Each field is either worked out from Campus OS data ("auto") or typed in by a person.
// Sources: Kakatiya University "Annual Report, Proforma for Affiliated Colleges" (20 items, due 31 December);
// JNTUH University Academic Audit Cell (online upload of faculty, staff, library, laboratories and building details);
// NAAC AQAR (seven criteria, filed every year). Confirm each format against the university's current circular before filing.

export interface Col { key: string; label: string }
export type FieldKind = 'auto' | 'text' | 'longtext' | 'number' | 'table';
export interface Field { key: string; label: string; kind: FieldKind; auto?: string; columns?: Col[]; hint?: string }
export interface Section { id: string; title: string; fields: Field[] }
export interface Template {
  code: string; name: string; authority: string; summary: string; frequency: 'yearly';
  /** month (1-12) and day the filing is normally due, for the calendar. */
  due: { month: number; day: number; note: string };
  /** The format was read from a published form (true) or is a starting outline that must be checked (false). */
  verified: boolean; sourceNote: string;
  sections: Section[];
}

const t = (key: string, label: string, hint?: string): Field => ({ key, label, kind: 'text', hint });
const a = (key: string, label: string, auto: string): Field => ({ key, label, kind: 'auto', auto });
const tbl = (key: string, label: string, columns: Col[], hint?: string): Field => ({ key, label, kind: 'table', columns, hint });
const long = (key: string, label: string, hint?: string): Field => ({ key, label, kind: 'longtext', hint });

const KU: Template = {
  code: 'ku-annual-report', name: 'Annual report of an affiliated college', authority: 'Kakatiya University, Warangal', frequency: 'yearly',
  summary: 'The yearly proforma every affiliated college sends to the Academic Branch. Covers the year from 1 April to 31 March.',
  due: { month: 12, day: 31, note: 'Late colleges are left out of the university annual report and reported to the Executive Council.' },
  verified: true, sourceNote: 'Kakatiya University, Annual Report proforma for affiliated colleges (2018-19), 20 items.',
  sections: [
    { id: 'profile', title: 'College profile', fields: [
      a('college.name', '1. Name of the college', 'college.name'), t('address', 'Address'), t('college_code', '2. College code number', 'Allotted by the university'),
      t('established', '3. Year of establishment'), t('principal', '4. Name and qualifications of the Principal'), t('phone', '5. Phone numbers'),
      t('management', '6. Nature of management'), t('affiliation', '7. Nature of affiliation'), t('society', '8. Society under which registered'),
      t('ugc_2f_12b', '9. Year of admission under 2(f)/12(B) of the UGC Act, or NAAC recognition'), t('status', '10. Status of the college'),
    ] },
    { id: 'courses', title: 'Courses and library', fields: [
      a('courses.list', '11. Courses offered', 'programs.list'),
      tbl('courses.medium', 'Medium, regular or self-financing, and ceiling strength', [{ key: 'course', label: 'Course' }, { key: 'medium', label: 'Medium' }, { key: 'type', label: 'Regular / SFC' }, { key: 'ceiling', label: 'Ceiling strength' }]),
      a('library.titles', '12. Library: titles', 'library.titles'), a('library.copies', 'Library: books (copies)', 'library.copies'),
      { key: 'library.journals', label: 'Library: journals', kind: 'number' }, { key: 'library.periodicals', label: 'Library: periodicals', kind: 'number' },
    ] },
    { id: 'activities', title: 'NSS, games and sports', fields: [
      t('nss.officer', '13. NSS: name of the Programme Officer'), { key: 'nss.students', label: 'NSS: students enrolled', kind: 'number' }, { key: 'nss.units', label: 'NSS: units functioning', kind: 'number' },
      long('nss.camps', 'NSS: special camps organised'),
      t('sports.director', '14. Games and sports: name of the Physical Director'), long('sports.facilities', 'Infrastructure available'), long('sports.games', 'Games for which training is imparted'), long('sports.tournaments', 'Tournaments conducted or participated in'),
    ] },
    { id: 'staff', title: 'Staff and research', fields: [
      a('staff.teaching', '15. Staff on rolls: teaching', 'staff.teaching'), a('staff.non_teaching', 'Staff on rolls: non-teaching', 'staff.non_teaching'), a('staff.by_department', 'Staff by department', 'staff.by_department'),
      tbl('staff.gender', 'Staff by cadre and gender', [{ key: 'cadre', label: 'Cadre' }, { key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }], 'Campus OS does not record staff gender yet, so type this in.'),
      a('research.list', '16. Research and publications during the year', 'publications.list'),
      tbl('research.scholars', 'Staff engaged in research work', [{ key: 'name', label: 'Name' }, { key: 'subject', label: 'Subject' }, { key: 'topic', label: 'Topic of research' }]),
    ] },
    { id: 'students', title: 'Students and results', fields: [
      a('students.gender', '17. Students enrolled, by course and gender', 'students.by_program'),
      a('results.list', '18. Results of the final examinations', 'results.by_program'),
      tbl('results.divisions', 'Pass divisions (I with distinction, I, II, pass)', [{ key: 'course', label: 'Course' }, { key: 'dist', label: 'I with distinction' }, { key: 'first', label: 'I division' }, { key: 'second', label: 'II division' }, { key: 'pass', label: 'Pass' }], 'Campus OS stores SGPA and pass or fail, not divisions.'),
      a('placement.summary', 'Placements during the year', 'placement.summary'),
    ] },
    { id: 'closing', title: 'Events and remarks', fields: [long('events', '19. Significant events of the year'), long('other', '20. Any other important information')] },
  ],
};

const AFFILIATION: Template = {
  code: 'affiliation-return', name: 'Affiliation return: faculty, library, laboratories and building', authority: 'Affiliating university (for example JNTUH, JNTUK, Osmania)', frequency: 'yearly',
  summary: 'The data an affiliating university collects every year before it inspects a college and extends its affiliation.',
  due: { month: 3, day: 31, note: 'Dates differ by university and year. Set the due date from the university circular.' },
  verified: false, sourceNote: 'Outline based on what the JNTUH University Academic Audit Cell says it collects (faculty, staff, library, laboratories, building). Confirm the fields with the current circular.',
  sections: [
    { id: 'faculty', title: 'Faculty and staff', fields: [a('staff.teaching', 'Teaching staff on rolls', 'staff.teaching'), a('staff.non_teaching', 'Non-teaching staff on rolls', 'staff.non_teaching'), a('staff.by_department', 'Staff by department', 'staff.by_department'),
      tbl('faculty.quals', 'Faculty with Ph.D., M.Tech and other qualifications, by department', [{ key: 'dept', label: 'Department' }, { key: 'phd', label: 'Ph.D.' }, { key: 'pg', label: 'Post-graduate' }, { key: 'ug', label: 'Graduate' }])] },
    { id: 'students', title: 'Intake and enrolment', fields: [a('students.gender', 'Students by course and gender', 'students.by_program'), a('results.list', 'Results', 'results.by_program')] },
    { id: 'library', title: 'Library', fields: [a('library.titles', 'Titles', 'library.titles'), a('library.copies', 'Books (copies)', 'library.copies'), { key: 'library.journals', label: 'Journals', kind: 'number' }] },
    { id: 'labs', title: 'Laboratories', fields: [tbl('labs.list', 'Laboratories and equipment', [{ key: 'lab', label: 'Laboratory' }, { key: 'dept', label: 'Department' }, { key: 'equipment', label: 'Key equipment' }, { key: 'status', label: 'Status' }])] },
    { id: 'building', title: 'Building and land', fields: [t('land', 'Land in acres'), t('built_up', 'Built-up area (sq. m)'), t('ownership', 'Ownership of the building'), long('amenities', 'Classrooms, hostels, sports ground and other facilities')] },
  ],
};

const CRITERIA = ['Curricular aspects', 'Teaching-learning and evaluation', 'Research, innovations and extension', 'Infrastructure and learning resources', 'Student support and progression', 'Governance, leadership and management', 'Institutional values and best practices'];
const NAAC: Template = {
  code: 'naac-aqar', name: 'Annual Quality Assurance Report (AQAR)', authority: 'NAAC, through the college IQAC', frequency: 'yearly',
  summary: 'The yearly self-report that keeps an accredited college’s status current. One page per criterion, with the figures Campus OS already holds filled in.',
  due: { month: 12, day: 31, note: 'NAAC guidance asks for the previous year’s AQAR before 31 December.' },
  verified: false, sourceNote: 'Criterion-level outline only. NAAC changes the metric list between cycles, so copy the current metric numbers from the template on the NAAC site.',
  sections: [
    { id: 'general', title: 'Institution details', fields: [a('college.name', 'Name of the institution', 'college.name'), t('naac_cycle', 'Accreditation cycle and grade'), t('iqac_coordinator', 'IQAC coordinator')] },
    ...CRITERIA.map((title, i): Section => ({ id: `c${i + 1}`, title: `Criterion ${i + 1}: ${title}`, fields: [
      ...(i === 1 ? [a('students.gender', 'Students enrolled', 'students.by_program'), a('results.list', 'Pass percentage', 'results.by_program'), a('staff.teaching', 'Full-time teachers', 'staff.teaching')] : []),
      ...(i === 2 ? [a('research.list', 'Publications by teachers', 'publications.list')] : []),
      ...(i === 3 ? [a('library.titles', 'Library titles', 'library.titles'), a('library.copies', 'Library books', 'library.copies')] : []),
      ...(i === 4 ? [a('placement.summary', 'Placement and progression', 'placement.summary')] : []),
      long(`c${i + 1}.narrative`, 'Key initiatives and outcomes this year'), tbl(`c${i + 1}.evidence`, 'Supporting documents', [{ key: 'metric', label: 'Metric number' }, { key: 'title', label: 'Document' }, { key: 'link', label: 'Link' }]),
    ] })),
  ],
};

export const TEMPLATES: readonly Template[] = [KU, AFFILIATION, NAAC];
export const templateOf = (code: string): Template | undefined => TEMPLATES.find((x) => x.code === code);

/** "2025-26" for a date: the Indian academic and financial year runs 1 April to 31 March. */
export function periodFor(d: Date): string {
  const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}
export function periodRange(period: string): { start: string; end: string } {
  const y = Number(period.slice(0, 4));
  return { start: `${y}-04-01`, end: `${y + 1}-03-31` };
}
/** Filings for a period fall due after it ends: for 2025-26 (1 April 2025 to 31 March 2026) the deadline is in calendar 2026. */
export function dueDate(tpl: Template, period: string): string {
  return `${Number(period.slice(0, 4)) + 1}-${String(tpl.due.month).padStart(2, '0')}-${String(tpl.due.day).padStart(2, '0')}`;
}
