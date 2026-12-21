/**
 * Loads a large, fake, deterministic data set into the demo college so every screen has something to show:
 * 28 branches x 180 students (5,040), 200 teaching + 50 non-teaching staff, departments, degrees and streams,
 * courses and curriculum, class sections, teacher assignments and a clash-free timetable.
 *
 * Run:  pnpm --filter @erp/api seed:demo        (reads apps/api/.env; aborts if the college already has data)
 * Everything is fake: emails end in @capabilio.test and names are invented. Phones are encrypted like real ones.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { PiiCrypto } from '../src/platform/pii';

const ADMIN_ID = process.argv.find((a) => a.startsWith('--admin='))?.slice(8) ?? 'c7fc9e50-2fa8-416f-8b40-118102d533db';
const PER_BRANCH = 180;
const RUNNING_YEAR = '2026-27';
const REGULATION = 'R26';

// ---------- deterministic randomness ----------
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rand = rng(20261218);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
const pad = (n: number, w: number) => String(n).padStart(w, '0');

const MALE = ['Aarav', 'Vivaan', 'Arjun', 'Sai', 'Rohit', 'Karthik', 'Rahul', 'Praneeth', 'Harsha', 'Naveen', 'Suresh', 'Ramesh', 'Vamsi', 'Kiran', 'Manoj', 'Ashok', 'Pavan', 'Sandeep', 'Ravi', 'Venkat', 'Teja', 'Charan', 'Dheeraj', 'Gopal', 'Jagadish', 'Lokesh', 'Mahesh', 'Nikhil', 'Omkar', 'Prasad', 'Rajesh', 'Srinivas', 'Tarun', 'Uday', 'Vijay', 'Yashwanth', 'Abhishek', 'Bharath', 'Chaitanya', 'Deepak', 'Eshwar', 'Faisal', 'Ganesh', 'Hemanth', 'Imran', 'Jayanth', 'Kalyan', 'Lakshman', 'Mohan', 'Nagesh'];
const FEMALE = ['Ananya', 'Diya', 'Meera', 'Sneha', 'Priya', 'Lakshmi', 'Divya', 'Harini', 'Keerthi', 'Pooja', 'Swathi', 'Anusha', 'Bhavana', 'Chandana', 'Deepika', 'Esha', 'Gayathri', 'Hema', 'Indu', 'Jyothi', 'Kavya', 'Lavanya', 'Madhavi', 'Navya', 'Padma', 'Rekha', 'Sravani', 'Tejaswini', 'Uma', 'Vaishnavi', 'Yamini', 'Zoya', 'Aishwarya', 'Bhargavi', 'Charitha', 'Dhanya', 'Gowri', 'Haritha', 'Isha', 'Jahnavi', 'Kruthi', 'Latha', 'Manasa', 'Nandini', 'Pallavi', 'Radhika', 'Sindhu', 'Tanvi', 'Vani', 'Yogitha'];
const SURNAMES = ['Reddy', 'Naidu', 'Sharma', 'Rao', 'Varma', 'Kumar', 'Chowdary', 'Patil', 'Iyer', 'Nair', 'Singh', 'Gupta', 'Das', 'Mehta', 'Shaik', 'Khan', 'Prasad', 'Raju', 'Murthy', 'Babu', 'Goud', 'Yadav', 'Verma', 'Joshi', 'Pillai', 'Menon', 'Bhat', 'Kulkarni', 'Desai', 'Banerjee', 'Sastry', 'Chandra', 'Rani', 'Devi', 'Sekhar', 'Reddi', 'Gowda', 'Hegde', 'Acharya', 'Thakur'];
const nameOf = (female: boolean) => `${pick(female ? FEMALE : MALE)} ${pick(SURNAMES)}`;

// ---------- the college structure ----------
const DEPARTMENTS: [string, string, number][] = [
  ['CSE', 'Computer Science and Engineering', 34], ['IT', 'Information Technology', 20], ['ECE', 'Electronics and Communication Engineering', 28],
  ['EEE', 'Electrical and Electronics Engineering', 26], ['MECH', 'Mechanical Engineering', 24], ['CIVIL', 'Civil Engineering', 20],
  ['AI', 'Computer Science (AI and Cyber Security)', 24], ['MGMT', 'Management Studies', 16], ['SH', 'Sciences and Humanities', 8],
];
const DEGREES: [string, string, 'diploma' | 'undergraduate' | 'postgraduate', number][] = [
  ['DIP', 'Diploma', 'diploma', 3], ['BTECH', 'B.Tech', 'undergraduate', 4], ['MTECH', 'M.Tech', 'postgraduate', 2], ['MCA', 'MCA', 'postgraduate', 2],
  ['MBA', 'MBA', 'postgraduate', 2], ['BBA', 'BBA', 'undergraduate', 3], ['BSC', 'B.Sc', 'undergraduate', 3], ['BCOM', 'B.Com', 'undergraduate', 3],
];
type Family = 'computing' | 'electronics' | 'electrical' | 'mechanical' | 'civil' | 'management' | 'science';
// [program code, degree code, stream, department, subject family, extra subjects]
const PROGRAMS: [string, string, string, string, Family, string[]][] = [
  ['DEEE', 'DIP', 'EEE', 'EEE', 'electrical', []], ['DECE', 'DIP', 'ECE', 'ECE', 'electronics', []], ['DMECH', 'DIP', 'Mechanical', 'MECH', 'mechanical', []],
  ['DCIVIL', 'DIP', 'Civil', 'CIVIL', 'civil', []], ['DCSE', 'DIP', 'Computers', 'CSE', 'computing', []],
  ['BEEE', 'BTECH', 'EEE', 'EEE', 'electrical', []], ['BECE', 'BTECH', 'ECE', 'ECE', 'electronics', []], ['BMECH', 'BTECH', 'Mechanical', 'MECH', 'mechanical', []],
  ['BCIVIL', 'BTECH', 'Civil', 'CIVIL', 'civil', []], ['BAIML', 'BTECH', 'AI/ML', 'AI', 'computing', ['Machine Learning', 'Deep Learning', 'Neural Networks']],
  ['BAIDS', 'BTECH', 'AI/DS', 'AI', 'computing', ['Statistics for Data Science', 'Data Mining', 'Big Data Analytics']],
  ['BCYBER', 'BTECH', 'Cyber Security', 'AI', 'computing', ['Cryptography', 'Network Security', 'Ethical Hacking']],
  ['CSE', 'BTECH', 'CSE', 'CSE', 'computing', []], ['BIT', 'BTECH', 'IT', 'IT', 'computing', ['Web Technologies', 'Cloud Computing']],
  ['MTCSE', 'MTECH', 'CSE', 'CSE', 'computing', ['Advanced Algorithms', 'Distributed Systems']], ['MTVLSI', 'MTECH', 'VLSI Design', 'ECE', 'electronics', ['VLSI Design', 'CMOS Circuits']],
  ['MTPS', 'MTECH', 'Power Systems', 'EEE', 'electrical', ['Power System Dynamics', 'HVDC Transmission']], ['MTSE', 'MTECH', 'Structural Engineering', 'CIVIL', 'civil', ['Advanced Structural Analysis', 'Finite Element Method']],
  ['MTTE', 'MTECH', 'Thermal Engineering', 'MECH', 'mechanical', ['Advanced Thermodynamics', 'Computational Fluid Dynamics']],
  ['MCA', 'MCA', 'Computer Applications', 'CSE', 'computing', ['Java Programming', 'Python Programming']],
  ['MBAFIN', 'MBA', 'Finance', 'MGMT', 'management', ['Investment Analysis', 'Corporate Finance']], ['MBAMKT', 'MBA', 'Marketing', 'MGMT', 'management', ['Consumer Behaviour', 'Brand Management']],
  ['MBAHR', 'MBA', 'Human Resources', 'MGMT', 'management', ['Talent Management', 'Industrial Relations']], ['MBABA', 'MBA', 'Business Analytics', 'MGMT', 'management', ['Data Analytics for Business', 'Predictive Modelling']],
  ['BBAGM', 'BBA', 'General Management', 'MGMT', 'management', []], ['BBABA', 'BBA', 'Business Analytics', 'MGMT', 'management', ['Business Analytics', 'Data Visualisation']],
  ['BSCCS', 'BSC', 'Computer Science', 'SH', 'science', []], ['BCOMCA', 'BCOM', 'Computer Applications', 'MGMT', 'management', ['Computerised Accounting', 'E-Commerce']],
];
const POOLS: Record<Family, string[]> = {
  computing: ['Programming Fundamentals', 'Data Structures', 'Discrete Mathematics', 'Computer Organization', 'Operating Systems', 'Database Management Systems', 'Computer Networks', 'Software Engineering', 'Design of Algorithms', 'Theory of Computation', 'Web Technologies', 'Compiler Design'],
  electronics: ['Network Analysis', 'Electronic Devices', 'Signals and Systems', 'Digital Electronics', 'Analog Circuits', 'Control Systems', 'Microprocessors', 'Communication Systems', 'Electromagnetic Fields', 'Power Electronics', 'Instrumentation', 'Embedded Systems'],
  electrical: ['Circuit Theory', 'Electrical Machines', 'Power Systems', 'Control Systems', 'Power Electronics', 'Electrical Measurements', 'Electromagnetic Fields', 'Switchgear and Protection', 'Utilization of Electrical Energy', 'Renewable Energy', 'Digital Electronics', 'Microcontrollers'],
  mechanical: ['Engineering Mechanics', 'Thermodynamics', 'Fluid Mechanics', 'Strength of Materials', 'Manufacturing Processes', 'Machine Design', 'Heat Transfer', 'Theory of Machines', 'Metrology', 'CAD/CAM', 'Automobile Engineering', 'Industrial Engineering'],
  civil: ['Engineering Mechanics', 'Surveying', 'Building Materials', 'Structural Analysis', 'Concrete Technology', 'Geotechnical Engineering', 'Hydrology', 'Transportation Engineering', 'Environmental Engineering', 'Design of Steel Structures', 'Estimation and Costing', 'Construction Management'],
  management: ['Principles of Management', 'Financial Accounting', 'Marketing Management', 'Organizational Behaviour', 'Business Statistics', 'Managerial Economics', 'Operations Management', 'Human Resource Management', 'Financial Management', 'Business Law', 'Strategic Management', 'Research Methods'],
  science: ['Mathematics', 'Physics', 'Programming in C', 'Data Structures', 'Statistics', 'Database Systems', 'Operating Systems', 'Web Programming', 'Python Programming', 'Numerical Methods', 'Computer Networks', 'Software Engineering'],
};
const ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI'];

// ---------- helpers ----------
const CHUNK = Number(process.env.SEED_CHUNK ?? 200); // small batches: very large messages upset some connection poolers
const step = (m: string) => process.stderr.write(`  ${m}\n`);
type Tx = pg.ClientBase;
async function bulk(tx: Tx, table: string, cols: [string, string][], rows: unknown[][]): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const params = cols.map((_, c) => chunk.map((r) => r[c]));
    step(`${table}: rows ${i + 1}-${i + chunk.length} of ${rows.length}`);
    await tx.query(`insert into ${table}(${cols.map((c) => c[0]).join(',')}) select * from unnest(${cols.map(([, t], c) => `$${c + 1}::${t}[]`).join(',')})`, params);
  }
}
const one = async <T,>(tx: Tx, sql: string, p: unknown[] = []): Promise<T | undefined> => (await tx.query(sql, p)).rows[0] as T | undefined;

async function main() {
  const dbUrl = process.env.DATABASE_URL; const key = process.env.PII_KEY;
  if (!dbUrl || !key) throw new Error('DATABASE_URL and PII_KEY must be set (apps/api/.env).');
  const pii = new PiiCrypto(key);
  // TLS 1.2 only: TLS 1.3 key updates trigger 'bad record mac' errors with some poolers.
  const pool = new pg.Pool({ connectionString: dbUrl, max: 1, ssl: { rejectUnauthorized: false, maxVersion: 'TLSv1.2' } });
  const tx = await pool.connect();
  // Diagnostics: remember the last statement so a dropped connection names its culprit.
  let lastSql = ''; const originalQuery = tx.query.bind(tx) as (...a: unknown[]) => Promise<unknown>;
  (tx as unknown as { query: unknown }).query = (...a: unknown[]) => { lastSql = String(typeof a[0] === 'string' ? a[0] : (a[0] as { text?: string })?.text ?? '').slice(0, 140).replace(/\s+/g, ' '); return originalQuery(...a); };
  tx.on('error', (e) => { process.stderr.write(`Connection error (${(e as { code?: string }).code}) during: ${lastSql}\n`); process.exit(1); });
  const t0 = Date.now();
  try {
    await tx.query('begin');
    const col = await one<{ college_id: string; college_name: string }>(tx, 'select * from platform.user_colleges($1)', [ADMIN_ID]);
    if (!col) throw new Error(`User ${ADMIN_ID} belongs to no college. Pass --admin=<user id>.`);
    const C = col.college_id;
    await tx.query(`select set_config('app.college_id', $1, true), set_config('app.user_id', $2, true)`, [C, ADMIN_ID]);

    const existing = Number((await one<{ n: string }>(tx, 'select count(*) as n from sis.students'))!.n);
    if (existing > 200) throw new Error(`${col.college_name} already has ${existing} students. Refusing to seed again.`);

    step('years');
    // academic years: the running year and the three before it
    const labels = ['2023-24', '2024-25', '2025-26', RUNNING_YEAR];
    const yearId = new Map<string, string>();
    for (const r of (await tx.query('select id, label from acad.academic_years')).rows) yearId.set(r.label, r.id);
    for (const l of labels) if (!yearId.has(l)) {
      const id = randomUUID(); const y = Number(l.slice(0, 4));
      await tx.query('insert into acad.academic_years(id, college_id, label, starts_on, ends_on) values ($1,$2,$3,$4,$5)', [id, C, l, `${y}-06-01`, `${y + 1}-05-31`]);
      yearId.set(l, id);
    }
    const runYear = yearId.get(RUNNING_YEAR)!;

    step('departments and degrees');
    // departments, degrees
    const deptId = new Map<string, string>();
    for (const r of (await tx.query('select id, code from acad.departments')).rows) deptId.set(r.code, r.id);
    for (const [code, name] of DEPARTMENTS) if (!deptId.has(code)) {
      const id = randomUUID(); await tx.query('insert into acad.departments(id, college_id, code, name) values ($1,$2,$3,$4)', [id, C, code, name]); deptId.set(code, id);
    }
    const degId = new Map<string, string>(); const degYears = new Map<string, number>();
    for (const [code, name, level, years] of DEGREES) {
      const id = randomUUID(); await tx.query('insert into acad.degrees(id, college_id, code, name, level, duration_years) values ($1,$2,$3,$4,$5,$6)', [id, C, code, name, level, years]);
      degId.set(code, id); degYears.set(code, years);
    }

    step('programs');
    // programs = streams
    const progId = new Map<string, string>();
    for (const r of (await tx.query('select id, code from acad.programs')).rows) progId.set(r.code, r.id);
    const degName = new Map(DEGREES.map((d) => [d[0], d[1]]));
    for (const [code, deg, stream, dept] of PROGRAMS) {
      const name = `${degName.get(deg)} ${stream}`;
      if (progId.has(code)) {
        await tx.query('update acad.programs set name=$2, duration_years=$3, degree_id=$4, stream=$5, department_id=$6 where id=$1', [progId.get(code), name, degYears.get(deg), degId.get(deg), stream, deptId.get(dept)]);
      } else {
        const id = randomUUID();
        await tx.query('insert into acad.programs(id, college_id, code, name, duration_years, degree_id, stream, department_id) values ($1,$2,$3,$4,$5,$6,$7,$8)',
          [id, C, code, name, degYears.get(deg), degId.get(deg), stream, deptId.get(dept)]);
        progId.set(code, id);
      }
    }

    step('students');
    // ---------- students, guardians, timeline ----------
    const counters = new Map<string, number>();
    for (const r of (await tx.query('select academic_year_id, program_id, last_no from sis.admission_counters')).rows) counters.set(`${r.academic_year_id}|${r.program_id}`, r.last_no);
    const have = new Map<string, number>();
    for (const r of (await tx.query('select academic_year_id, program_id, count(*)::int n from sis.students group by 1,2')).rows) have.set(`${r.academic_year_id}|${r.program_id}`, r.n);

    const studentRows: unknown[][] = []; const guardianRows: unknown[][] = []; const eventRows: unknown[][] = [];
    const batches: { program: string; programId: string; yearLabel: string; semester: number; studentIds: string[] }[] = [];
    let phoneSeq = 0;
    for (const [code, deg] of PROGRAMS) {
      const years = degYears.get(deg)!; const pid = progId.get(code)!; const perBatch = PER_BRANCH / years;
      for (let i = 0; i < years; i++) {
        const label = `${2026 - i}-${pad((2027 - i) % 100, 2)}`; const yid = yearId.get(label)!;
        const k = `${yid}|${pid}`; let seq = counters.get(k) ?? 0; const already = have.get(k) ?? 0;
        const ids: string[] = []; const level = DEGREES.find((d) => d[0] === deg)![2];
        for (let n = already; n < perBatch; n++) {
          const id = randomUUID(); ids.push(id); seq += 1;
          const female = rand() < (code.startsWith('BMECH') || code.startsWith('DMECH') || code === 'BCIVIL' ? 0.2 : code.startsWith('MBA') || code.startsWith('BBA') ? 0.5 : 0.42);
          const full = nameOf(female); const admission = `${pad((2026 - i) % 100, 2)}${code}${pad(seq, 4)}`;
          const age = level === 'diploma' ? 16 + Math.floor(rand() * 2) : level === 'undergraduate' ? 18 + Math.floor(rand() * 2) : 21 + Math.floor(rand() * 4);
          const dob = `${2026 - i - age}-${pad(1 + Math.floor(rand() * 12), 2)}-${pad(1 + Math.floor(rand() * 28), 2)}`;
          const phone = String(6000000000 + (++phoneSeq * 7919) % 3999999999);
          studentRows.push([id, C, admission, full, `${admission.toLowerCase()}@students.capabilio.test`, pii.encrypt(phone), pii.blindIndex(phone), dob, female ? 'female' : 'male', pid, yid]);
          const gname = `${pick(MALE)} ${full.split(' ')[1]}`;
          const gphone = String(6000000000 + (++phoneSeq * 7919) % 3999999999);
          guardianRows.push([randomUUID(), C, id, gname, 'father', pii.encrypt(gphone)]);
          eventRows.push([C, id, 'enrolled', ADMIN_ID, 'Sample data']);
        }
        counters.set(k, seq);
        batches.push({ program: code, programId: pid, yearLabel: label, semester: 2 * i + 1, studentIds: ids });
      }
    }
    await bulk(tx, 'sis.students', [['id', 'uuid'], ['college_id', 'uuid'], ['admission_no', 'text'], ['full_name', 'text'], ['email', 'text'], ['phone_enc', 'text'], ['phone_bidx', 'text'], ['dob', 'date'], ['gender', 'text'], ['program_id', 'uuid'], ['academic_year_id', 'uuid']], studentRows);
    await bulk(tx, 'sis.guardians', [['id', 'uuid'], ['college_id', 'uuid'], ['student_id', 'uuid'], ['name', 'text'], ['relation', 'text'], ['phone_enc', 'text']], guardianRows);
    await bulk(tx, 'sis.student_events', [['college_id', 'uuid'], ['student_id', 'uuid'], ['kind', 'text'], ['actor_id', 'uuid'], ['note', 'text']], eventRows);
    for (const [k, last] of counters) {
      const [y, p] = k.split('|');
      await tx.query(`insert into sis.admission_counters(college_id, academic_year_id, program_id, last_no) values ($1,$2,$3,$4)
                      on conflict (college_id, academic_year_id, program_id) do update set last_no = excluded.last_no`, [C, y, p, last]);
    }

    step('courses');
    // ---------- courses and curriculum ----------
    const courseRows: unknown[][] = []; const curriculumRows: unknown[][] = [];
    const coursesBySem = new Map<string, { id: string; periods: number; lab: boolean }[]>();
    for (const [code, deg, , dept, family, extra] of PROGRAMS) {
      const pool = [...extra, ...POOLS[family]]; const sems = degYears.get(deg)! * 2; let cursor = 0;
      for (let sem = 1; sem <= sems; sem++) {
        const list: { id: string; periods: number; lab: boolean }[] = [];
        for (let k = 1; k <= 5; k++) {
          const id = randomUUID(); const lab = k === 5; const base = pool[cursor % pool.length]!; const round = Math.floor(cursor / pool.length); cursor += 1;
          const title = lab ? `${base}${ROMAN[round] ?? ''} Laboratory` : `${base}${ROMAN[round] ?? ''}`;
          const credits = lab ? 1.5 : 3;
          courseRows.push([id, C, `${code}${sem}0${k}`, title, deptId.get(dept), credits, lab ? 0 : 3, 0, lab ? 3 : 0, lab ? 'lab' : 'core']);
          curriculumRows.push([randomUUID(), C, progId.get(code), REGULATION, sem, id, false]);
          list.push({ id, periods: 3, lab });
        }
        coursesBySem.set(`${code}|${sem}`, list);
      }
    }
    await bulk(tx, 'acad.courses', [['id', 'uuid'], ['college_id', 'uuid'], ['code', 'text'], ['title', 'text'], ['department_id', 'uuid'], ['credits', 'numeric'], ['lecture_hours', 'int'], ['tutorial_hours', 'int'], ['practical_hours', 'int'], ['course_type', 'text']], courseRows);
    await bulk(tx, 'acad.curriculum_entries', [['id', 'uuid'], ['college_id', 'uuid'], ['program_id', 'uuid'], ['regulation', 'text'], ['semester', 'int'], ['course_id', 'uuid'], ['is_elective', 'boolean']], curriculumRows);

    step('staff');
    // ---------- staff ----------
    const staffUsers: { userId: string; dept: string | null; kind: 'teaching' | 'non_teaching'; role: string }[] = [];
    const staffRows: unknown[][] = []; let tNo = 0; let nNo = 0;
    const emailCount = new Map<string, number>();
    const register = async (full: string, role: string) => {
      const userId = randomUUID(); const base = full.toLowerCase().replace(/[^a-z]+/g, '.'); const c = (emailCount.get(base) ?? 0) + 1; emailCount.set(base, c);
      const email = `${base}${c > 1 ? c : ''}@capabilio.test`;
      await tx.query('select platform.register_member($1,$2,$3,$4)', [userId, email, full, role]);
      return userId;
    };
    const rank = (i: number, n: number) => (i < Math.round(n * 0.08) ? 'Professor' : i < Math.round(n * 0.25) ? 'Associate Professor' : 'Assistant Professor');
    for (const [dcode, , count] of DEPARTMENTS) {
      for (let i = 0; i < count; i++) {
        const female = rand() < 0.4; const full = `${i === 0 ? 'Dr ' : ''}${nameOf(female)}`; const role = i === 0 ? 'hod' : 'faculty';
        const userId = await register(full, role); tNo += 1;
        const qual = dcode === 'MGMT' ? pick(['MBA', 'Ph.D (Management)', 'MBA, NET']) : dcode === 'SH' ? pick(['M.Sc, Ph.D', 'M.Sc, B.Ed', 'M.A, Ph.D']) : pick(['M.Tech', 'M.Tech, Ph.D', 'Ph.D', 'M.E']);
        staffRows.push([randomUUID(), C, userId, `T${pad(tNo, 4)}`, 'teaching', deptId.get(dcode), i === 0 ? 'Professor and Head of Department' : rank(i, count), qual, `${2005 + Math.floor(rand() * 21)}-${pad(1 + Math.floor(rand() * 12), 2)}-${pad(1 + Math.floor(rand() * 28), 2)}`]);
        staffUsers.push({ userId, dept: dcode, kind: 'teaching', role });
      }
    }
    const NON_TEACHING: [string, string, number][] = [['office_staff', 'Office Assistant', 18], ['clerk', 'Junior Assistant', 8], ['lab_assistant', 'Lab Technician', 14], ['librarian', 'Librarian', 3], ['accountant', 'Accounts Officer', 5], ['registrar', 'Registrar', 2]];
    for (const [role, designation, count] of NON_TEACHING) {
      for (let i = 0; i < count; i++) {
        const userId = await register(nameOf(rand() < 0.45), role); nNo += 1;
        const dept = role === 'lab_assistant' ? DEPARTMENTS[i % 6]![0] : null;
        staffRows.push([randomUUID(), C, userId, `N${pad(nNo, 4)}`, 'non_teaching', dept ? deptId.get(dept) : null, designation, pick(['B.Sc', 'Diploma', 'B.Com', 'MBA', 'B.A', 'ITI']), `${2008 + Math.floor(rand() * 18)}-${pad(1 + Math.floor(rand() * 12), 2)}-${pad(1 + Math.floor(rand() * 28), 2)}`]);
        staffUsers.push({ userId, dept, kind: 'non_teaching', role });
      }
    }
    await bulk(tx, 'hr.staff', [['id', 'uuid'], ['college_id', 'uuid'], ['user_id', 'uuid'], ['employee_no', 'text'], ['kind', 'text'], ['department_id', 'uuid'], ['designation', 'text'], ['qualification', 'text'], ['joined_on', 'date']], staffRows);

    step('sections');
    // ---------- sections, student placement ----------
    const taken = new Map<string, Set<string>>();
    for (const r of (await tx.query('select program_id, academic_year_id, semester, name from acad.sections')).rows) {
      const k = `${r.program_id}|${r.academic_year_id}|${r.semester}`; (taken.get(k) ?? taken.set(k, new Set()).get(k)!).add(r.name);
    }
    const sectionRows: unknown[][] = []; const placeRows: unknown[][] = []; const sections: { id: string; program: string; semester: number }[] = [];
    for (const b of batches) {
      if (b.studentIds.length === 0) continue;
      const k = `${b.programId}|${runYear}|${b.semester}`; const used = taken.get(k) ?? new Set<string>();
      const groups = Math.ceil(b.studentIds.length / 60); const names: string[] = [];
      for (let c = 0; names.length < groups; c++) { const nm = String.fromCharCode(65 + c); if (!used.has(nm)) names.push(nm); }
      names.forEach((name, g) => {
        const id = randomUUID(); sectionRows.push([id, C, b.programId, runYear, b.semester, name]); sections.push({ id, program: b.program, semester: b.semester });
        for (const sid of b.studentIds.filter((_, idx) => idx % groups === g)) placeRows.push([C, id, sid, runYear, b.semester]);
      });
    }
    await bulk(tx, 'acad.sections', [['id', 'uuid'], ['college_id', 'uuid'], ['program_id', 'uuid'], ['academic_year_id', 'uuid'], ['semester', 'int'], ['name', 'text']], sectionRows);
    await bulk(tx, 'acad.section_students', [['college_id', 'uuid'], ['section_id', 'uuid'], ['student_id', 'uuid'], ['academic_year_id', 'uuid'], ['semester', 'int']], placeRows);

    step('offerings');
    // ---------- offerings (teacher per course) ----------
    const teachersByDept = new Map<string, string[]>(); const load = new Map<string, number>();
    for (const s of staffUsers) if (s.kind === 'teaching' && s.dept) { (teachersByDept.get(s.dept) ?? teachersByDept.set(s.dept, []).get(s.dept)!).push(s.userId); load.set(s.userId, 0); }
    const programDept = new Map(PROGRAMS.map((p) => [p[0], p[3]]));
    const offeringRows: unknown[][] = []; const offerings: { id: string; sectionId: string; facultyId: string; periods: number; lab: boolean }[] = [];
    for (const sec of sections) {
      const list = coursesBySem.get(`${sec.program}|${sec.semester}`) ?? []; const teachers = teachersByDept.get(programDept.get(sec.program)!)!;
      for (const course of list) {
        const t = teachers.reduce((best, cur) => (load.get(cur)! < load.get(best)! ? cur : best), teachers[0]!);
        load.set(t, load.get(t)! + 1); const id = randomUUID();
        offeringRows.push([id, C, sec.id, course.id, t]); offerings.push({ id, sectionId: sec.id, facultyId: t, periods: course.periods, lab: course.lab });
      }
    }
    await bulk(tx, 'acad.offerings', [['id', 'uuid'], ['college_id', 'uuid'], ['section_id', 'uuid'], ['course_id', 'uuid'], ['faculty_id', 'uuid']], offeringRows);

    step('timetable');
    // ---------- timetable (greedy, never double-books a section, teacher or room) ----------
    const PERIODS = 8; const DAYS = 6;
    const busySec = new Set<string>(); const busyFac = new Set<string>(); const busyRoom = new Set<string>();
    for (const r of (await tx.query('select section_id, faculty_id, weekday, period, room from acad.timetable_slots where academic_year_id = $1', [runYear])).rows) {
      busySec.add(`${r.section_id}|${r.weekday}|${r.period}`); busyFac.add(`${r.faculty_id}|${r.weekday}|${r.period}`); if (r.room) busyRoom.add(`${String(r.room).toLowerCase()}|${r.weekday}|${r.period}`);
    }
    const CLASSROOMS = Array.from({ length: 40 }, (_, i) => `R-${101 + i}`); const LABS = Array.from({ length: 20 }, (_, i) => `LAB-${pad(i + 1, 2)}`);
    const slotRows: unknown[][] = []; let unplaced = 0;
    offerings.forEach((o, oi) => {
      const days = new Map<number, number>();
      for (let n = 0; n < o.periods; n++) {
        let placed = false;
        const dayOrder = [...Array(DAYS).keys()].map((d) => d + 1).sort((a, b) => (days.get(a) ?? 0) - (days.get(b) ?? 0) || ((a + oi) % DAYS) - ((b + oi) % DAYS));
        for (const d of dayOrder) {
          for (let q = 0; q < PERIODS && !placed; q++) {
            const p = ((q + oi) % PERIODS) + 1;
            if (busySec.has(`${o.sectionId}|${d}|${p}`) || busyFac.has(`${o.facultyId}|${d}|${p}`)) continue;
            const room = (o.lab ? LABS : CLASSROOMS).find((r) => !busyRoom.has(`${r.toLowerCase()}|${d}|${p}`)) ?? null;
            busySec.add(`${o.sectionId}|${d}|${p}`); busyFac.add(`${o.facultyId}|${d}|${p}`); if (room) busyRoom.add(`${room.toLowerCase()}|${d}|${p}`);
            slotRows.push([randomUUID(), C, o.id, o.sectionId, o.facultyId, runYear, d, p, room]); days.set(d, (days.get(d) ?? 0) + 1); placed = true;
          }
          if (placed) break;
        }
        if (!placed) unplaced += 1;
      }
    });
    await bulk(tx, 'acad.timetable_slots', [['id', 'uuid'], ['college_id', 'uuid'], ['offering_id', 'uuid'], ['section_id', 'uuid'], ['faculty_id', 'uuid'], ['academic_year_id', 'uuid'], ['weekday', 'smallint'], ['period', 'smallint'], ['room', 'text']], slotRows);

    if (!(await one(tx, 'select 1 from acad.periods limit 1'))) {
      const bells: [number, string, string][] = [[1, '09:00', '09:50'], [2, '09:50', '10:40'], [3, '10:50', '11:40'], [4, '11:40', '12:30'], [5, '13:20', '14:10'], [6, '14:10', '15:00'], [7, '15:10', '16:00'], [8, '16:00', '16:50']];
      for (const [p, s, e] of bells) await tx.query('insert into acad.periods(college_id, period, label, starts_at, ends_at) values ($1,$2,$3,$4,$5)', [C, p, `Period ${p}`, s, e]);
    }

    const total = await one<Record<string, string>>(tx, `select (select count(*) from sis.students) students, (select count(*) from hr.staff) staff, (select count(*) from acad.programs) programs,
      (select count(*) from acad.courses) courses, (select count(*) from acad.sections) sections, (select count(*) from acad.offerings) offerings, (select count(*) from acad.timetable_slots) slots`);
    await tx.query('commit');
    process.stdout.write(`Seeded ${col.college_name} in ${((Date.now() - t0) / 1000).toFixed(1)}s: ${JSON.stringify(total)}; periods that did not fit: ${unplaced}\n`);
  } catch (err) {
    await tx.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    tx.release(); await pool.end();
  }
}

main().catch((err: unknown) => { process.stderr.write(`Seed failed, nothing was written: ${err instanceof Error ? err.message : String(err)}\n`); process.exit(1); });
