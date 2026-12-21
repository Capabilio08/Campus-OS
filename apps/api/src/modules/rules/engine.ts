import { z } from 'zod';

// The calculation rules a university sets. Everything the college computes (internal marks, grades, SGPA, CGPA, percentage, attendance shortage)
// reads from one of these, so a change of regulation is a change of settings, not of code.

const pct = z.number().min(0).max(100);
export const rulesSchema = z.object({
  attendance: z.object({
    minimumPercent: pct,
    /** Between this and the minimum a student may be allowed to sit exams with permission (condonation). Below it they are detained. Null means there is no such band. */
    condonationFloor: pct.nullable(),
    countOnDuty: z.boolean(), countApprovedLeave: z.boolean(),
  }),
  internal: z.object({
    midMax: z.number().positive().max(100), labMax: z.number().positive().max(100), internalMax: z.number().positive().max(100),
    /** average: both tests count equally. best_of_two: only the better one. best_weighted: the better test counts more. */
    theoryMethod: z.enum(['average', 'best_of_two', 'best_weighted']),
    higherWeight: pct, // used by best_weighted: the better test's share, the other gets the rest
  }),
  external: z.object({ max: z.number().positive().max(100) }),
  pass: z.object({ minTotalPercent: pct, minExternalPercent: pct, minInternalPercent: pct }),
  grades: z.array(z.object({ min: pct, grade: z.string().trim().min(1).max(4), points: z.number().min(0).max(10) })).min(2).max(15),
  sgpa: z.object({ creditBasis: z.enum(['registered', 'earned']) }),
  percentage: z.object({ offset: z.number().min(0).max(10), multiplier: z.number().min(1).max(100) }),
}).superRefine((r, ctx) => {
  const g = [...r.grades].sort((a, b) => b.min - a.min);
  if (g[g.length - 1]!.min !== 0) ctx.addIssue({ code: 'custom', path: ['grades'], message: 'The lowest grade must start at 0%, so every mark gets a grade' });
  if (new Set(g.map((x) => x.min)).size !== g.length) ctx.addIssue({ code: 'custom', path: ['grades'], message: 'Two grades start at the same percentage' });
  if (new Set(g.map((x) => x.grade.toUpperCase())).size !== g.length) ctx.addIssue({ code: 'custom', path: ['grades'], message: 'Each grade letter can be used once' });
  for (let i = 1; i < g.length; i++) if (g[i]!.points > g[i - 1]!.points) ctx.addIssue({ code: 'custom', path: ['grades'], message: 'A higher percentage cannot earn fewer grade points than a lower one' });
  if (r.attendance.condonationFloor !== null && r.attendance.condonationFloor >= r.attendance.minimumPercent) ctx.addIssue({ code: 'custom', path: ['attendance', 'condonationFloor'], message: 'The condonation band must start below the minimum attendance' });
  if (r.internal.internalMax + r.external.max > 200) ctx.addIssue({ code: 'custom', path: ['external', 'max'], message: 'Internal and external marks together are more than 200' });
});
export type Rules = z.infer<typeof rulesSchema>;

/** What the college does until a university's rules are published: common Indian engineering practice. Confirm against your university's regulations. */
export const DEFAULT_RULES: Rules = {
  attendance: { minimumPercent: 75, condonationFloor: 65, countOnDuty: true, countApprovedLeave: false },
  internal: { midMax: 25, labMax: 30, internalMax: 30, theoryMethod: 'average', higherWeight: 75 },
  external: { max: 70 },
  pass: { minTotalPercent: 40, minExternalPercent: 35, minInternalPercent: 0 },
  grades: [
    { min: 90, grade: 'O', points: 10 }, { min: 80, grade: 'A+', points: 9 }, { min: 70, grade: 'A', points: 8 }, { min: 60, grade: 'B+', points: 7 },
    { min: 50, grade: 'B', points: 6 }, { min: 40, grade: 'C', points: 5 }, { min: 0, grade: 'F', points: 0 },
  ],
  sgpa: { creditBasis: 'registered' },
  percentage: { offset: 0.75, multiplier: 10 },
};

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- attendance
export type AttendanceStanding = 'ok' | 'condonable' | 'detained';
/** Attended over held, as a percentage. No classes held yet means no percentage. */
export const attendancePercent = (attended: number, held: number): number | null => (held > 0 ? round1((attended / held) * 100) : null);
export function attendanceStanding(r: Rules, percent: number | null): AttendanceStanding {
  if (percent === null || percent >= r.attendance.minimumPercent) return 'ok';
  return r.attendance.condonationFloor !== null && percent >= r.attendance.condonationFloor ? 'condonable' : 'detained';
}

// ---------------------------------------------------------------- internal marks
/** Internal marks out of the internal maximum. A lab course uses the lab mark; a theory course combines the two mid-term tests by the chosen method. Null until the marks are in. */
export function internalMarks(r: Rules, isLab: boolean, mid1: number | null, mid2: number | null, lab: number | null): number | null {
  const i = r.internal;
  if (isLab) return lab === null ? null : round1(Math.min(lab, i.labMax) / i.labMax * i.internalMax);
  if (mid1 === null || mid2 === null) return null;
  const hi = Math.max(mid1, mid2); const lo = Math.min(mid1, mid2);
  const share = i.theoryMethod === 'best_of_two' ? hi / i.midMax : i.theoryMethod === 'best_weighted' ? (hi * i.higherWeight + lo * (100 - i.higherWeight)) / 100 / i.midMax : (mid1 + mid2) / (2 * i.midMax);
  return round1(share * i.internalMax);
}

// ---------------------------------------------------------------- a course result
export interface CourseOutcome { total: number; totalMax: number; percent: number; grade: string; points: number; passed: boolean; reasons: string[] }
export function gradeFor(r: Rules, percent: number): { grade: string; points: number } {
  const g = [...r.grades].sort((a, b) => b.min - a.min).find((x) => percent >= x.min)!;
  return { grade: g.grade, points: g.points };
}
/** Total, grade and pass or fail for one course from its internal and end-semester marks. A failed course gets the lowest grade whatever its total. */
export function courseOutcome(r: Rules, internal: number, external: number): CourseOutcome {
  const totalMax = r.internal.internalMax + r.external.max; const total = round1(internal + external); const percent = round2((total / totalMax) * 100);
  const reasons: string[] = [];
  if (external < (r.pass.minExternalPercent / 100) * r.external.max) reasons.push(`End-semester marks are below ${r.pass.minExternalPercent}% of ${r.external.max}`);
  if (internal < (r.pass.minInternalPercent / 100) * r.internal.internalMax) reasons.push(`Internal marks are below ${r.pass.minInternalPercent}% of ${r.internal.internalMax}`);
  if (percent < r.pass.minTotalPercent) reasons.push(`Total is below ${r.pass.minTotalPercent}%`);
  const passed = reasons.length === 0;
  const lowest = [...r.grades].sort((a, b) => a.min - b.min)[0]!;
  const g = passed ? gradeFor(r, percent) : { grade: lowest.grade, points: 0 };
  return { total, totalMax, percent, grade: g.grade, points: passed ? Math.max(g.points, 0) : 0, passed, reasons };
}

// ---------------------------------------------------------------- semester and overall
export interface CourseLine { credits: number; points: number; passed: boolean }
export interface SemesterOutcome { sgpa: number; creditsRegistered: number; creditsEarned: number; result: 'pass' | 'pass_with_backlog' | 'fail' }
/** SGPA is the credit-weighted average of grade points. The basis is either every registered credit, or only the credits of courses passed. */
export function semesterOutcome(r: Rules, courses: readonly CourseLine[]): SemesterOutcome {
  const registered = courses.reduce((n, c) => n + c.credits, 0); const earned = courses.filter((c) => c.passed).reduce((n, c) => n + c.credits, 0);
  const basis = r.sgpa.creditBasis === 'earned' ? earned : registered;
  const weighted = courses.reduce((n, c) => n + c.credits * c.points, 0);
  const failed = courses.filter((c) => !c.passed).length;
  return { sgpa: basis > 0 ? round2(weighted / basis) : 0, creditsRegistered: registered, creditsEarned: earned, result: failed === 0 ? 'pass' : failed === courses.length ? 'fail' : 'pass_with_backlog' };
}
/** CGPA: every semester's SGPA weighted by its credits (on the same basis as the SGPA). */
export function cgpa(r: Rules, semesters: readonly { sgpa: number; creditsRegistered: number; creditsEarned: number }[]): number | null {
  const w = (s: { creditsRegistered: number; creditsEarned: number }) => (r.sgpa.creditBasis === 'earned' ? s.creditsEarned : s.creditsRegistered);
  const credits = semesters.reduce((n, s) => n + w(s), 0);
  return credits > 0 ? round2(semesters.reduce((n, s) => n + s.sgpa * w(s), 0) / credits) : null;
}
/** The equivalent percentage a university quotes for a CGPA, for example (CGPA - 0.75) x 10. Never below zero. */
export const cgpaToPercent = (r: Rules, c: number): number => Math.max(0, round2((c - r.percentage.offset) * r.percentage.multiplier));

/** A short, plain-language description of each rule, shown to people who read the published rules. */
export function describe(r: Rules): string[] {
  const a = r.attendance; const i = r.internal;
  return [
    `Attendance: at least ${a.minimumPercent}% of classes${a.condonationFloor === null ? '' : `; between ${a.condonationFloor}% and ${a.minimumPercent}% can be condoned`}.`,
    `Internal marks are out of ${i.internalMax}. A theory course uses ${i.theoryMethod === 'average' ? 'the average of the two mid-term tests' : i.theoryMethod === 'best_of_two' ? 'the better of the two mid-term tests' : `${i.higherWeight}% of the better and ${100 - i.higherWeight}% of the other mid-term test`}, each out of ${i.midMax}. A lab course uses the lab mark out of ${i.labMax}.`,
    `End-semester marks are out of ${r.external.max}. To pass: ${r.pass.minExternalPercent}% in the end-semester exam and ${r.pass.minTotalPercent}% overall${r.pass.minInternalPercent ? `, and ${r.pass.minInternalPercent}% in internals` : ''}.`,
    `Grades: ${[...r.grades].sort((x, y) => y.min - x.min).map((g) => `${g.grade} from ${g.min}% (${g.points})`).join(', ')}.`,
    `SGPA is the credit-weighted average of grade points over ${r.sgpa.creditBasis === 'earned' ? 'credits earned' : 'all registered credits'}. Percentage = (CGPA − ${r.percentage.offset}) × ${r.percentage.multiplier}.`,
  ];
}
