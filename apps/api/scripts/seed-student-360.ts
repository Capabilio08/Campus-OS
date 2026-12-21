/**
 * Adds realistic SAMPLE data behind every tab of a student's profile, for all students in the demo college:
 * mothers, results (mid, internal, external, SGPA), fees (tuition, exam, hostel, mess, transport, fines), attendance,
 * hostel/bus status, Capabilio performance snapshots and staff remarks.
 *
 * Run:  pnpm --filter @erp/api seed:360     (reads apps/api/.env)
 * Phases are independent, retried on dropped connections, and skipped if already done, so re-running is safe.
 * All of it is fake. The Exams, Fees and Attendance modules will replace it with real records.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { PiiCrypto } from '../src/platform/pii';

const ADMIN_ID = process.argv.find((a) => a.startsWith('--admin='))?.slice(8) ?? 'c7fc9e50-2fa8-416f-8b40-118102d533db';
const CHUNK = Number(process.env.SEED_CHUNK ?? 200);
const RUNNING_START = 2026;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rand = rng(20261219);
const pick = <T,>(l: readonly T[]): T => l[Math.floor(rand() * l.length)]!;
const pad = (n: number, w: number) => String(n).padStart(w, '0');
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const half = (v: number) => Math.round(v * 2) / 2;
const step = (m: string) => process.stderr.write(`  ${m}\n`);

const FEMALE = ['Ananya', 'Diya', 'Meera', 'Sneha', 'Priya', 'Lakshmi', 'Divya', 'Harini', 'Keerthi', 'Pooja', 'Swathi', 'Anusha', 'Bhavana', 'Chandana', 'Deepika', 'Gayathri', 'Hema', 'Jyothi', 'Kavya', 'Lavanya', 'Madhavi', 'Navya', 'Padma', 'Rekha', 'Sravani', 'Uma', 'Vani', 'Radhika', 'Sindhu', 'Vijaya'];
const FEE_TIER: Record<string, number> = { DIP: 30000, BTECH: 90000, MTECH: 70000, MCA: 65000, MBA: 95000, BBA: 55000, BSC: 40000, BCOM: 35000 };
const ROUTES: [string, string[]][] = [
  ['Route 1 - Beach Road', ['Beach Road', 'RK Beach', 'Siripuram', 'Dwaraka Nagar']], ['Route 2 - Madhurawada', ['Madhurawada', 'Marikavalasa', 'Yendada', 'Rushikonda']],
  ['Route 3 - Gajuwaka', ['Gajuwaka', 'Kurmannapalem', 'Sheela Nagar', 'Scindia']], ['Route 4 - NAD Junction', ['NAD Junction', 'Kancharapalem', 'Maharani Peta', 'Akkayyapalem']],
  ['Route 5 - Anakapalle', ['Anakapalle', 'Sabbavaram', 'Pendurthi', 'Vepagunta']], ['Route 6 - Bheemili', ['Bheemili', 'Tagarapuvalasa', 'Anandapuram', 'Boyapalem']],
];
const REMARKS: Record<string, [string, string, string[]]> = {
  academic_pos: ['academic', 'positive', ['Consistently scores well in internal assessments.', 'Shows strong understanding of core concepts and helps classmates.', 'Excellent performance in the laboratory sessions this semester.']],
  academic_neg: ['academic', 'concern', ['Marks in the mid-term examinations are below the class average; needs extra support.', 'Has missed assignment submissions in two subjects.', 'Struggling with the practical component; recommended for remedial lab hours.']],
  discipline_pos: ['discipline', 'positive', ['Exemplary conduct; helped organise the department symposium.', 'Punctual and respectful; a good influence on the class.']],
  discipline_neg: ['discipline', 'concern', ['Late to morning classes repeatedly this month.', 'Spoken to about mobile phone use during lectures.', 'Counselled after an incident in the library; no further action needed.']],
  physical_pos: ['physical', 'positive', ['Represented the college in the inter-college volleyball tournament.', 'Regular participant in morning fitness sessions.', 'Selected for the university athletics team.']],
  physical_neg: ['physical', 'concern', ['Has missed three consecutive sports practice sessions.', 'Advised to take part in the physical fitness programme.']],
  achievement: ['achievement', 'positive', ['Won first prize in the state-level hackathon.', 'Published a paper at the college technical symposium.', 'Completed an industry internship with a strong report.', 'Secured a podium finish in the inter-college quiz.']],
  general: ['general', 'neutral', ['Discussed career plans with the HOD; interested in higher studies.', 'Parent meeting held; family is supportive and informed.', 'Applied for a scholarship; documents are in order.']],
};

type Tx = pg.ClientBase;
async function bulk(tx: Tx, table: string, cols: [string, string][], rows: unknown[][]): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    await tx.query(`insert into ${table}(${cols.map((c) => c[0]).join(',')}) select * from unnest(${cols.map(([, t], c) => `$${c + 1}::${t}[]`).join(',')})`, cols.map((_, c) => chunk.map((r) => r[c])));
  }
  step(`${table}: ${rows.length.toLocaleString()} rows`);
}
const one = async <T,>(tx: Tx, sql: string, p: unknown[] = []): Promise<T | undefined> => (await tx.query(sql, p)).rows[0] as T | undefined;

interface Student { id: string; admission_no: string; full_name: string; gender: string; program_id: string; program_code: string; degree: string; join_start: number; dept: string | null }
interface Ctx { C: string; students: Student[]; yearId: Map<number, string>; curriculum: Map<string, { id: string; credits: number; lab: boolean }[]>; pii: PiiCrypto }

async function withConnection<T>(url: string, college: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const pool = new pg.Pool({ connectionString: url, max: 1, ssl: { rejectUnauthorized: false, maxVersion: 'TLSv1.2' } });
    const tx = await pool.connect();
    try {
      let dropped: Error | null = null; tx.on('error', (e) => { dropped = e; });
      await tx.query('begin');
      const out = await college(tx);
      if (dropped) throw dropped;
      await tx.query('commit');
      return out;
    } catch (err) {
      await tx.query('rollback').catch(() => undefined);
      if (attempt >= 6) throw err;
      step(`connection problem (${err instanceof Error ? err.message.slice(0, 60) : err}); retrying ${attempt}/5`);
    } finally {
      tx.release(true); await pool.end().catch(() => undefined);
    }
  }
}

async function load(tx: Tx): Promise<Ctx> {
  const key = process.env.PII_KEY; if (!key) throw new Error('PII_KEY must be set (apps/api/.env).');
  const col = await one<{ college_id: string }>(tx, 'select * from platform.user_colleges($1)', [ADMIN_ID]);
  if (!col) throw new Error('The admin user belongs to no college. Pass --admin=<user id>.');
  await tx.query(`select set_config('app.college_id', $1, true), set_config('app.user_id', $2, true)`, [col.college_id, ADMIN_ID]);
  const students = (await tx.query(
    `select s.id, s.admission_no, s.full_name, coalesce(s.gender, 'male') as gender, s.program_id, p.code as program_code, coalesce(d.code, 'OTHER') as degree,
            substr(y.label, 1, 4)::int as join_start, dep.code as dept
       from sis.students s join acad.programs p on p.id = s.program_id join acad.academic_years y on y.id = s.academic_year_id
       left join acad.degrees d on d.id = p.degree_id left join acad.departments dep on dep.id = p.department_id order by s.admission_no`)).rows as Student[];
  const yearId = new Map<number, string>();
  for (const r of (await tx.query('select id, label from acad.academic_years')).rows) yearId.set(Number(String(r.label).slice(0, 4)), r.id);
  const curriculum = new Map<string, { id: string; credits: number; lab: boolean }[]>();
  for (const r of (await tx.query(`select e.program_id, e.semester, c.id, c.credits::float8 as credits, (c.course_type = 'lab') as lab
                                     from acad.curriculum_entries e join acad.courses c on c.id = e.course_id order by c.code`)).rows) {
    const k = `${r.program_id}|${r.semester}`; (curriculum.get(k) ?? curriculum.set(k, []).get(k)!).push({ id: r.id, credits: r.credits, lab: r.lab });
  }
  return { C: col.college_id, students, yearId, curriculum, pii: new PiiCrypto(key) };
}

const abilityOf = new Map<string, number>();
const ability = (id: string) => { let a = abilityOf.get(id); if (a === undefined) { a = 0.45 + 0.5 * ((rand() + rand() + rand()) / 3); abilityOf.set(id, a); } return a; };
const years = (s: Student) => RUNNING_START - s.join_start; // completed academic years

async function phaseSetup(tx: Tx, x: Ctx): Promise<void> {
  // mothers
  const mothers = x.students.map((s) => {
    const phone = String(6000000000 + ((x.students.indexOf(s) + 1) * 104729 + 5000) % 3999999999);
    return [randomUUID(), x.C, s.id, `${pick(FEMALE)} ${s.full_name.split(' ').at(-1)}`, 'mother', x.pii.encrypt(phone)];
  });
  await bulk(tx, 'sis.guardians', [['id', 'uuid'], ['college_id', 'uuid'], ['student_id', 'uuid'], ['name', 'text'], ['relation', 'text'], ['phone_enc', 'text']], mothers);

  // two physical directors (re-labelled from existing office assistants; staff count stays 250)
  const pe = (await tx.query(`select s.id, s.user_id from hr.staff s where s.kind = 'non_teaching' and s.designation = 'Office Assistant' order by s.employee_no limit 2`)).rows;
  for (const p of pe) {
    await tx.query(`update hr.staff set designation = 'Physical Director', department_id = null where id = $1`, [p.id]);
    await tx.query(`update platform.memberships set role_id = (select id from platform.roles where code = 'pe_coordinator') where user_id = $1`, [p.user_id]);
  }

  // hostel / day scholar / bus
  const svc: unknown[][] = []; const roomLoad = new Map<string, number>(); // rooms are shared: up to 3 students each
  for (const s of x.students) {
    const female = s.gender === 'female';
    if (rand() < 0.25) {
      const block = female ? pick(['C', 'D']) : pick(['A', 'B']); let room = '';
      for (let tries = 0; tries < 200; tries++) { // a bounded search for a room with space, never an open-ended loop
        room = `${100 * (1 + Math.floor(rand() * 4)) + 1 + Math.floor(rand() * 40)}`;
        if ((roomLoad.get(`${block}${room}`) ?? 0) < 3) break;
      }
      roomLoad.set(`${block}${room}`, (roomLoad.get(`${block}${room}`) ?? 0) + 1);
      svc.push([x.C, s.id, 'hostel', block, room, 'none', null, null]);
    } else if (rand() < 0.4) {
      const [route, stops] = pick(ROUTES); svc.push([x.C, s.id, 'day_scholar', null, null, 'college_bus', route, pick(stops)]);
    } else svc.push([x.C, s.id, 'day_scholar', null, null, rand() < 0.5 ? 'own_vehicle' : 'none', null, null]);
  }
  await bulk(tx, 'campus.student_services', [['college_id', 'uuid'], ['student_id', 'uuid'], ['residence', 'text'], ['hostel_block', 'text'], ['room_no', 'text'], ['transport', 'text'], ['bus_route', 'text'], ['bus_stop', 'text']], svc);

  // attendance (current semester) and Capabilio performance
  const runYear = x.yearId.get(RUNNING_START)!; const att: unknown[][] = []; const perfScores: { id: string; overall: number }[] = [];
  const perf: unknown[][] = [];
  for (const s of x.students) {
    const a = ability(s.id); const sem = 2 * years(s) + 1; const propensity = clamp(0.8 + (rand() - 0.5) * 0.36 + (a - 0.7) * 0.3, 0.5, 0.98);
    for (const c of x.curriculum.get(`${s.program_id}|${sem}`) ?? []) {
      const held = 38 + Math.floor(rand() * 7); const attended = Math.min(held, Math.max(0, Math.round(held * clamp(propensity + (rand() - 0.5) * 0.16, 0.35, 1))));
      att.push([x.C, s.id, c.id, runYear, sem, held, attended]);
    }
    const overall = Math.round(clamp(100 * (0.55 * a + 0.45 * rand()) , 18, 98)); perfScores.push({ id: s.id, overall });
  }
  await bulk(tx, 'att.course_attendance', [['college_id', 'uuid'], ['student_id', 'uuid'], ['course_id', 'uuid'], ['academic_year_id', 'uuid'], ['semester', 'int'], ['classes_held', 'int'], ['classes_attended', 'int']], att);
  const sorted = [...perfScores].sort((p, q) => p.overall - q.overall);
  const percentile = new Map(sorted.map((p, i) => [p.id, Math.round((i / (sorted.length - 1)) * 100)]));
  for (const p of perfScores) {
    const j = () => clamp(Math.round(p.overall + (rand() - 0.5) * 30), 5, 99);
    const trend = [0, 1, 2, 3, 4, 5].map((k) => clamp(Math.round(p.overall - (5 - k) * (2 + rand() * 2) + (rand() - 0.5) * 6), 5, 99)); trend[5] = p.overall;
    perf.push([x.C, p.id, 'sample', p.overall, j(), j(), j(), j(), j(), 800 + p.overall * 9 + Math.floor(rand() * 120), 8 + Math.round(p.overall * 2.4 + rand() * 25), Math.floor(rand() * 31), percentile.get(p.id) ?? 50, JSON.stringify(trend)]);
  }
  await bulk(tx, 'perf.capabilio_snapshots', [['college_id', 'uuid'], ['student_id', 'uuid'], ['source', 'text'], ['overall_score', 'int'], ['aptitude', 'int'], ['coding', 'int'], ['communication', 'int'], ['domain_skills', 'int'], ['problem_solving', 'int'], ['arena_rating', 'int'], ['challenges_solved', 'int'], ['streak_days', 'int'], ['college_percentile', 'int'], ['trend', 'jsonb']], perf);

  // remarks from staff
  const staff = (await tx.query(`select s.user_id, s.kind, dep.code as dept, (select r.code from platform.memberships m join platform.roles r on r.id = m.role_id where m.user_id = s.user_id and m.status = 'active' order by r.code limit 1) as role
                                    from hr.staff s left join acad.departments dep on dep.id = s.department_id`)).rows;
  const byDept = new Map<string, { user_id: string; role: string }[]>(); const coaches = staff.filter((s: { role: string }) => s.role === 'pe_coordinator'); const others = staff.filter((s: { kind: string; role: string }) => s.kind === 'non_teaching' && ['office_staff', 'registrar'].includes(s.role));
  for (const s of staff) if (s.kind === 'teaching' && s.dept) (byDept.get(s.dept) ?? byDept.set(s.dept, []).get(s.dept)!).push(s);
  const rem: unknown[][] = []; const now = Date.now();
  for (const s of x.students) {
    if (rand() > 0.35) continue;
    const a = ability(s.id); const count = 1 + Math.floor(rand() * 3);
    for (let n = 0; n < count; n++) {
      const r = rand(); let key = r < 0.34 ? (a > 0.68 ? 'academic_pos' : 'academic_neg') : r < 0.5 ? (a > 0.6 ? 'discipline_pos' : 'discipline_neg') : r < 0.68 ? (rand() < 0.75 ? 'physical_pos' : 'physical_neg') : r < 0.8 ? 'achievement' : 'general';
      const [category, sentiment, texts] = REMARKS[key]!;
      const pool = category === 'physical' && coaches.length ? coaches : category === 'general' && others.length ? others : (byDept.get(s.dept ?? '') ?? [...byDept.values()][0]!);
      const author = pick(pool);
      rem.push([randomUUID(), x.C, s.id, author.user_id, author.role, category, sentiment, pick(texts), new Date(now - Math.floor(rand() * 330) * 86400000 - Math.floor(rand() * 86400000)).toISOString()]);
    }
  }
  await bulk(tx, 'sis.student_remarks', [['id', 'uuid'], ['college_id', 'uuid'], ['student_id', 'uuid'], ['author_id', 'uuid'], ['author_role', 'text'], ['category', 'text'], ['sentiment', 'text'], ['body', 'text'], ['created_at', 'timestamptz']], rem);
}

const gradeOf = (t: number): [string, number] => (t >= 90 ? ['O', 10] : t >= 80 ? ['A+', 9] : t >= 70 ? ['A', 8] : t >= 60 ? ['B+', 7] : t >= 50 ? ['B', 6] : t >= 40 ? ['C', 5] : ['F', 0]);

async function phaseExams(tx: Tx, x: Ctx): Promise<void> {
  const courseRows: unknown[][] = []; const semRows: unknown[][] = [];
  for (const s of x.students) {
    const a = ability(s.id); const done = years(s) * 2;
    for (let sem = 1; sem <= done + 1; sem++) {
      const yearStart = s.join_start + Math.floor((sem - 1) / 2); const yid = x.yearId.get(yearStart)!; const list = x.curriculum.get(`${s.program_id}|${sem}`) ?? [];
      if (list.length === 0) continue;
      if (sem === done + 1) { // semester in progress: first mid-term only
        for (const c of list) courseRows.push([randomUUID(), x.C, s.id, c.id, yid, sem, c.lab ? null : half(clamp(25 * (a + (rand() - 0.5) * 0.3), 4, 25)), null, c.lab ? half(clamp(30 * (a + (rand() - 0.5) * 0.25), 8, 30)) : null, null, null, null, c.credits, null, null, 'in_progress', false]);
        continue;
      }
      let weighted = 0; let registered = 0; let earned = 0; let failed = 0;
      for (const c of list) {
        const absent = rand() < 0.004; const m1 = half(clamp(25 * (a + (rand() - 0.5) * 0.3), 3, 25)); const m2 = half(clamp(25 * (a + (rand() - 0.5) * 0.3), 3, 25));
        const labInternal = c.lab ? half(clamp(30 * (a + (rand() - 0.5) * 0.22), 9, 30)) : null; const internal = c.lab ? labInternal! : Math.round(((m1 + m2) / 50) * 30);
        const ext = absent ? null : half(clamp(70 * (a + (rand() - 0.5) * 0.42), 6, 70)); const total = ext === null ? null : internal + ext;
        const pass = !absent && ext !== null && ext >= 28 && total !== null && total >= 40;
        const [grade, points] = pass ? gradeOf(total!) : ['F', 0] as [string, number];
        const cleared = !pass && sem <= done - 2 && rand() < 0.45;
        registered += c.credits; weighted += points * c.credits; if (pass || cleared) earned += c.credits; if (!pass && !cleared) failed += 1;
        courseRows.push([randomUUID(), x.C, s.id, c.id, yid, sem, c.lab ? null : m1, c.lab ? null : m2, labInternal, internal, ext, total, c.credits, absent ? null : grade, absent ? null : points, absent ? 'absent' : pass ? 'pass' : 'fail', cleared]);
      }
      semRows.push([randomUUID(), x.C, s.id, sem, yid, Math.round((weighted / registered) * 100) / 100, registered, earned, failed === 0 ? 'pass' : failed > list.length / 2 ? 'fail' : 'pass_with_backlog']);
    }
  }
  await bulk(tx, 'exam.course_results', [['id', 'uuid'], ['college_id', 'uuid'], ['student_id', 'uuid'], ['course_id', 'uuid'], ['academic_year_id', 'uuid'], ['semester', 'int'], ['mid1', 'numeric'], ['mid2', 'numeric'], ['lab_internal', 'numeric'], ['internal_total', 'numeric'], ['external_marks', 'numeric'], ['total_marks', 'numeric'], ['credits', 'numeric'], ['grade', 'text'], ['grade_points', 'numeric'], ['status', 'text'], ['backlog_cleared', 'boolean']], courseRows);
  await bulk(tx, 'exam.semester_results', [['id', 'uuid'], ['college_id', 'uuid'], ['student_id', 'uuid'], ['semester', 'int'], ['academic_year_id', 'uuid'], ['sgpa', 'numeric'], ['credits_registered', 'numeric'], ['credits_earned', 'numeric'], ['result', 'text']], semRows);
}

async function phaseFees(tx: Tx, x: Ctx): Promise<void> {
  const svc = new Map<string, { residence: string; transport: string }>();
  for (const r of (await tx.query('select student_id, residence, transport from campus.student_services')).rows) svc.set(r.student_id, r);
  const rows: unknown[][] = []; let receipt = Number((await one<{ n: string }>(tx, 'select count(*) as n from fin.fee_ledger'))!.n); // receipts keep counting across blocks
  const add = (s: Student, yearStart: number, type: string, desc: string, amount: number, due: string, mode: 'paid' | 'running') => {
    const yid = x.yearId.get(yearStart)!; const r = rand(); const running = mode === 'running' && yearStart === RUNNING_START;
    const dueDate = new Date(due); const today = new Date('2026-12-18'); const isPast = dueDate <= today;
    let status = 'paid'; let paid = amount;
    if (running) {
      const pPaid = !isPast ? 0.2 : type === 'tuition' ? (dueDate < new Date('2026-09-01') ? 0.95 : 0.72) : 0.85;
      if (r > pPaid) { if (r < pPaid + 0.07 && isPast) { status = 'partial'; paid = Math.round(amount * (0.4 + rand() * 0.4)); } else { status = 'due'; paid = 0; } }
    } else if (r > 0.985) { status = 'due'; paid = 0; }
    const paidOn = paid > 0 ? new Date(dueDate.getTime() - Math.floor(rand() * 20) * 86400000).toISOString().slice(0, 10) : null;
    rows.push([randomUUID(), x.C, s.id, yid, type, desc, amount, due, paid, paidOn, paid > 0 ? `RCT-${yearStart}-${pad(++receipt, 6)}` : null, status]);
  };
  for (const s of x.students) {
    const tier = FEE_TIER[s.degree] ?? 50000; const sv = svc.get(s.id); const female = s.gender === 'female';
    for (let y = s.join_start; y <= RUNNING_START; y++) {
      const m = y === RUNNING_START ? 'running' : 'paid'; const term = Math.round(tier / 2 / 100) * 100;
      add(s, y, 'tuition', 'Tuition fee - Term 1', term, `${y}-07-15`, m); add(s, y, 'tuition', 'Tuition fee - Term 2', term, `${y}-12-15`, m);
      add(s, y, 'exam', 'Examination fee - Semester 1', 1500, `${y}-10-10`, m); add(s, y, 'exam', 'Examination fee - Semester 2', 1500, `${y + 1}-03-10`, m);
      add(s, y, 'sports', rand() < 0.5 ? 'Sports and cultural fee' : 'Laboratory fee', 1000 + Math.floor(rand() * 3) * 500, `${y}-08-01`, m);
      if (sv?.residence === 'hostel') {
        add(s, y, 'hostel', 'Hostel fee - Term 1', female ? 26000 : 24000, `${y}-07-20`, m); add(s, y, 'hostel', 'Hostel fee - Term 2', female ? 26000 : 24000, `${y}-12-20`, m);
        add(s, y, 'mess', 'Mess fee - Term 1', 18000, `${y}-07-20`, m); add(s, y, 'mess', 'Mess fee - Term 2', 18000, `${y}-12-20`, m);
      } else if (sv?.transport === 'college_bus') {
        add(s, y, 'transport', 'Bus fee - Term 1', 9500, `${y}-07-20`, m); add(s, y, 'transport', 'Bus fee - Term 2', 9500, `${y}-12-20`, m);
      }
      if (y === RUNNING_START && rand() < 0.06) add(s, y, 'fine', pick(['Library fine - overdue books', 'Attendance shortage fine', 'Late fee - tuition Term 1']), 100 * (1 + Math.floor(rand() * 8)), `${y}-11-15`, 'running');
    }
  }
  await bulk(tx, 'fin.fee_ledger', [['id', 'uuid'], ['college_id', 'uuid'], ['student_id', 'uuid'], ['academic_year_id', 'uuid'], ['fee_type', 'text'], ['description', 'text'], ['amount_due', 'numeric'], ['due_on', 'date'], ['amount_paid', 'numeric'], ['paid_on', 'date'], ['receipt_no', 'text'], ['status', 'text']], rows);
}

async function main() {
  const url = process.env.DATABASE_URL; if (!url) throw new Error('DATABASE_URL must be set (apps/api/.env).');
  const t0 = Date.now();
  const phases: [string, string, (tx: Tx, x: Ctx) => Promise<void>][] = [
    ['setup (mothers, hostel and bus, attendance, performance, remarks)', 'select count(*) as n from campus.student_services', phaseSetup],
    ['exam results', 'select count(*) as n from exam.course_results', phaseExams],
  ];
  for (const [name, guard, fn] of phases) {
    step(`phase: ${name}`);
    await withConnection(url, async (tx) => {
      const x = await load(tx);
      if (Number((await one<{ n: string }>(tx, guard))!.n) > 0) { step('  already done, skipping'); return; }
      await fn(tx, x);
    });
  }
  // Fees are the largest set, so they go in blocks of students, each committed on its own and skipped if already done.
  const BLOCK = 400; step('phase: fees (in blocks)');
  for (;;) {
    const left = await withConnection(url, async (tx) => {
      const x = await load(tx);
      const done = new Set((await tx.query('select distinct student_id from fin.fee_ledger')).rows.map((r: { student_id: string }) => r.student_id));
      const todo = x.students.filter((st) => !done.has(st.id));
      if (todo.length === 0) return 0;
      await phaseFees(tx, { ...x, students: todo.slice(0, BLOCK) });
      return todo.length - Math.min(BLOCK, todo.length);
    });
    step(`  ${left.toLocaleString()} students still to do`);
    if (left === 0) break;
  }
  process.stdout.write(`Done in ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);
}

main().catch((err: unknown) => { process.stderr.write(`Seed failed: ${err instanceof Error ? err.message : String(err)}\n`); process.exit(1); });
