import type { Tx } from '../../platform/tenant-tx';
import { periodRange } from './templates';

export interface TableValue { columns: { key: string; label: string }[]; rows: Record<string, string | number>[] }
export type AutoValue = string | number | TableValue;
interface Ctx { collegeId: string; period: string }
type Source = (tx: Tx, c: Ctx) => Promise<AutoValue>;

const table = (columns: [string, string][], rows: Record<string, string | number>[]): TableValue => ({ columns: columns.map(([key, label]) => ({ key, label })), rows });
const num = async (tx: Tx, sql: string, p: unknown[] = []) => Number((await tx.query<{ n: number }>(sql, p)).rows[0]!.n);

/** Everything Campus OS can fill in on its own. Each source reads the live records for the report's year. */
export const SOURCES: Record<string, Source> = {
  'college.name': async (tx, c) => (await tx.query<{ name: string }>('select name from platform.colleges where id = $1', [c.collegeId])).rows[0]?.name ?? '',
  'programs.list': async (tx) => {
    const r = await tx.query<{ name: string; duration_years: number; students: number }>(
      `select p.name, p.duration_years, count(s.id) filter (where s.status = 'active')::int as students from acad.programs p left join sis.students s on s.program_id = p.id group by p.id order by p.name`);
    return table([['name', 'Course'], ['years', 'Duration (years)'], ['students', 'Students on roll']], r.rows.map((x) => ({ name: x.name, years: x.duration_years, students: x.students })));
  },
  'library.titles': (tx) => num(tx, 'select count(*)::int as n from library.books'),
  'library.copies': (tx) => num(tx, 'select coalesce(sum(copies), 0)::int as n from library.books'),
  'staff.teaching': (tx, c) => num(tx, `select count(*)::int as n from hr.staff where kind = 'teaching' and status <> 'resigned' and (joined_on is null or joined_on <= $1)`, [periodRange(c.period).end]),
  'staff.non_teaching': (tx, c) => num(tx, `select count(*)::int as n from hr.staff where kind = 'non_teaching' and status <> 'resigned' and (joined_on is null or joined_on <= $1)`, [periodRange(c.period).end]),
  'staff.by_department': async (tx, c) => {
    const r = await tx.query<{ dept: string; teaching: number; non_teaching: number }>(
      `select coalesce(d.name, 'No department') as dept, count(*) filter (where s.kind = 'teaching')::int as teaching, count(*) filter (where s.kind = 'non_teaching')::int as non_teaching
         from hr.staff s left join acad.departments d on d.id = s.department_id where s.status <> 'resigned' and (s.joined_on is null or s.joined_on <= $1) group by 1 order by 1`, [periodRange(c.period).end]);
    return table([['dept', 'Department'], ['teaching', 'Teaching'], ['non_teaching', 'Non-teaching']], r.rows.map((x) => ({ dept: x.dept, teaching: x.teaching, non_teaching: x.non_teaching })));
  },
  'publications.list': async (tx, c) => {
    const y = Number(c.period.slice(0, 4));
    const r = await tx.query<{ staff: string; title: string; kind: string; venue: string | null; year: number | null }>(
      `select u.full_name as staff, p.title, p.kind, p.venue, p.year from hr.staff_publications p join platform.users u on u.id = p.user_id where p.year between $1 and $2 order by p.year, u.full_name, p.title`, [y, y + 1]);
    return table([['staff', 'Staff member'], ['title', 'Title'], ['kind', 'Type'], ['venue', 'Venue'], ['year', 'Year']], r.rows.map((x) => ({ staff: x.staff, title: x.title, kind: x.kind, venue: x.venue ?? '', year: x.year ?? '' })));
  },
  'students.by_program': async (tx) => {
    const r = await tx.query<{ program: string; male: number; female: number; other: number; total: number }>(
      `select p.name as program, count(*) filter (where s.gender = 'male')::int as male, count(*) filter (where s.gender = 'female')::int as female,
              count(*) filter (where s.gender is distinct from 'male' and s.gender is distinct from 'female')::int as other, count(*)::int as total
         from sis.students s join acad.programs p on p.id = s.program_id where s.status = 'active' group by p.name order by p.name`);
    return table([['program', 'Course'], ['male', 'Male'], ['female', 'Female'], ['other', 'Other / not stated'], ['total', 'Total']], r.rows.map((x) => ({ ...x })));
  },
  'results.by_program': async (tx, c) => {
    const r = await tx.query<{ program: string; appeared: number; passed: number; failed: number }>(
      `select p.name as program, count(*)::int as appeared, count(*) filter (where r.result = 'pass')::int as passed, count(*) filter (where r.result <> 'pass')::int as failed
         from exam.semester_results r join sis.students s on s.id = r.student_id join acad.programs p on p.id = s.program_id join acad.academic_years y on y.id = r.academic_year_id
        where y.label = $1 group by p.name order by p.name`, [c.period]);
    return table([['program', 'Course'], ['appeared', 'Appeared'], ['passed', 'Passed'], ['failed', 'Failed or with backlog'], ['percent', 'Pass %']],
      r.rows.map((x) => ({ ...x, percent: x.appeared ? Math.round((x.passed / x.appeared) * 1000) / 10 : 0 })));
  },
  'placement.summary': async (tx, c) => {
    const { start, end } = periodRange(c.period);
    const r = await tx.query<{ offers: number; students: number; avg_ctc: number | null; companies: number }>(
      `select count(*)::int as offers, count(distinct a.student_id)::int as students, round(avg(d.ctc_lpa), 2)::float8 as avg_ctc, count(distinct d.company_id)::int as companies
         from placement.applications a join placement.drives d on d.id = a.drive_id where a.status = 'offered' and d.drive_on between $1 and $2`, [start, end]);
    const x = r.rows[0]!;
    return table([['offers', 'Offers'], ['students', 'Students placed'], ['companies', 'Companies'], ['avg', 'Average package (LPA)']], [{ offers: x.offers, students: x.students, companies: x.companies, avg: x.avg_ctc ?? '' }]);
  },
};

export async function computeAuto(tx: Tx, c: Ctx, keys: string[]): Promise<Record<string, AutoValue>> {
  const out: Record<string, AutoValue> = {};
  for (const k of [...new Set(keys)]) { const fn = SOURCES[k]; if (fn) out[k] = await fn(tx, c); } // one tx = one connection, so these run in turn
  return out;
}
