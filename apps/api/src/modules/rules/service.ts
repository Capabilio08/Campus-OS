import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { uuid } from '../ops/common';
import { DEFAULT_RULES, attendancePercent, attendanceStanding, cgpa, cgpaToPercent, courseOutcome, describe, internalMarks, rulesSchema, semesterOutcome, type Rules } from './engine';

type Perms = ReadonlySet<string>;

/** The rules in force for a program and, when given, the batch (the academic year a student joined): its published version, else the built-in defaults. A stored config that no longer validates is ignored rather than breaking results. */
export async function effectiveRules(tx: Tx, programId: string, batchYearId?: string | null): Promise<{ rules: Rules; fromSet: boolean }> {
  const r = (await tx.query<{ c: unknown }>('select acad.rules_for($1, $2) as c', [programId, batchYearId ?? null])).rows[0]?.c;
  const parsed = r ? rulesSchema.safeParse(r) : null;
  return parsed?.success ? { rules: parsed.data, fromSet: true } : { rules: DEFAULT_RULES, fromSet: false };
}

export interface RuleSetCard { id: string; name: string; scope: 'college' | 'degree' | 'program'; scopeName: string; batch: string | null; note: string | null; publishedVersion: number | null; publishedAt: string | null; hasDraft: boolean; canEdit: boolean; summary: string[] }

/** Whether this person may draft rules for a rule set: anyone with rules.manage for the whole college, a head of department only for programs they can see. */
async function canDraft(tx: Tx, p: Perms, programId: string | null): Promise<boolean> {
  if (!p.has('rules.manage')) return false;
  if (p.has('rules.publish')) return true;
  if (!programId) return false;
  // programs are not hidden by row security, so ask the scope functions: a head of department may draft for their own department's programs only
  return (await tx.query(`select 1 where (select platform.scope_all()) or $1::uuid = any(coalesce((select platform.scope_program_ids()), '{}'::uuid[]))`, [programId])).rows.length > 0;
}

export async function listRuleSets(tx: Tx, p: Perms): Promise<{ sets: RuleSetCard[]; defaults: string[] }> {
  const r = await tx.query<{ id: string; name: string; note: string | null; degree_id: string | null; program_id: string | null; degree: string | null; program: string | null; batch: string | null; pv: number | null; pat: string | null; pc: unknown; draft: boolean }>(
    `select rs.id, rs.name, rs.note, rs.degree_id, rs.program_id, d.name as degree, pr.name as program, fy.label as batch,
            pub.version as pv, pub.published_at::text as pat, pub.config as pc, exists (select 1 from acad.rule_versions x where x.rule_set_id = rs.id and x.status = 'draft') as draft
       from acad.rule_sets rs left join acad.degrees d on d.id = rs.degree_id left join acad.programs pr on pr.id = rs.program_id left join acad.academic_years fy on fy.id = rs.from_year_id
       left join acad.rule_versions pub on pub.rule_set_id = rs.id and pub.status = 'published' order by (rs.program_id is null and rs.degree_id is null) desc, rs.degree_id is null, fy.starts_on nulls first, rs.name`);
  const sets: RuleSetCard[] = [];
  for (const x of r.rows) {
    const cfg = x.pc ? rulesSchema.safeParse(x.pc) : null;
    sets.push({ id: x.id, name: x.name, scope: x.program_id ? 'program' : x.degree_id ? 'degree' : 'college', scopeName: x.program ?? x.degree ?? 'Whole college', batch: x.batch, note: x.note, publishedVersion: x.pv, publishedAt: x.pat, hasDraft: x.draft,
      canEdit: await canDraft(tx, p, x.program_id), summary: cfg?.success ? describe(cfg.data).slice(0, 2) : [] });
  }
  return { sets, defaults: describe(DEFAULT_RULES) };
}

const createSchema = z.object({ name: z.string().trim().min(2).max(80), degreeId: uuid.optional().or(z.literal('').transform(() => undefined)), programId: uuid.optional().or(z.literal('').transform(() => undefined)), copyFrom: uuid.optional().or(z.literal('').transform(() => undefined)), fromYearId: uuid.optional().or(z.literal('').transform(() => undefined)) });

/** A new rule set starts as a draft, copied from another set or from the defaults. Nothing changes for anyone until it is published. */
export async function createRuleSet(tx: Tx, collegeId: string, userId: string, p: Perms, raw: unknown): Promise<string> {
  const b = createSchema.parse(raw);
  if (b.degreeId && b.programId) throw new AcademicsError('Choose a degree or a program, not both', 'invalid');
  if (!(await canDraft(tx, p, b.programId ?? null))) throw new AcademicsError(p.has('rules.manage') ? 'A head of department can set rules for their own programs only' : 'You are not allowed to set rules', 'forbidden');
  if (b.fromYearId && !(await tx.query('select 1 from acad.academic_years where id = $1', [b.fromYearId])).rows[0]) throw new AcademicsError('Unknown academic year', 'invalid');
  let base: Rules = DEFAULT_RULES;
  if (b.copyFrom) {
    const src = (await tx.query<{ c: unknown }>(`select coalesce(d.config, pub.config) as c from acad.rule_sets rs left join acad.rule_versions d on d.rule_set_id = rs.id and d.status = 'draft' left join acad.rule_versions pub on pub.rule_set_id = rs.id and pub.status = 'published' where rs.id = $1`, [b.copyFrom])).rows[0];
    const ok = src?.c ? rulesSchema.safeParse(src.c) : null; if (ok?.success) base = ok.data;
  }
  try {
    const id = (await tx.query<{ id: string }>('insert into acad.rule_sets(college_id, name, degree_id, program_id, from_year_id, created_by) values ($1,$2,$3,$4,$5,$6) returning id', [collegeId, b.name, b.degreeId ?? null, b.programId ?? null, b.fromYearId ?? null, userId])).rows[0]!.id;
    await tx.query(`insert into acad.rule_versions(college_id, rule_set_id, version, status, config, created_by) values ($1,$2,1,'draft',$3::jsonb,$4)`, [collegeId, id, JSON.stringify(base), userId]);
    return id;
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw new AcademicsError('That name, or that scope, already has a rule set', 'conflict');
    throw e;
  }
}

export interface RuleSetDetail {
  id: string; name: string; scope: string; batch: string | null; fromYearId: string | null; programId: string | null; degreeId: string | null; canEdit: boolean; canPublish: boolean;
  draft: { version: number; config: Rules; by: string | null; at: string } | null; published: { version: number; config: Rules; at: string | null; by: string | null; note: string | null } | null;
  editing: Rules; history: { version: number; status: string; at: string; by: string | null; note: string | null }[]; plain: string[];
}
export async function ruleSetDetail(tx: Tx, id: string, p: Perms): Promise<RuleSetDetail> {
  const rs = (await tx.query<{ id: string; name: string; degree_id: string | null; program_id: string | null; degree: string | null; program: string | null; from_year_id: string | null; batch: string | null }>(
    `select rs.id, rs.name, rs.degree_id, rs.program_id, d.name as degree, pr.name as program, rs.from_year_id, fy.label as batch from acad.rule_sets rs left join acad.degrees d on d.id = rs.degree_id left join acad.programs pr on pr.id = rs.program_id left join acad.academic_years fy on fy.id = rs.from_year_id where rs.id = $1`, [uuid.parse(id)])).rows[0];
  if (!rs) throw new AcademicsError('Rule set not found', 'not_found');
  const vs = (await tx.query<{ version: number; status: string; config: unknown; at: string; by: string | null; pat: string | null; pby: string | null; note: string | null }>(
    `select v.version, v.status, v.config, v.created_at::text as at, u.full_name as by, v.published_at::text as pat, pu.full_name as pby, v.note
       from acad.rule_versions v left join platform.users u on u.id = v.created_by left join platform.users pu on pu.id = v.published_by where v.rule_set_id = $1 order by v.version desc`, [rs.id])).rows;
  const parse = (c: unknown): Rules => { const r = rulesSchema.safeParse(c); return r.success ? r.data : DEFAULT_RULES; };
  const dr = vs.find((v) => v.status === 'draft'); const pb = vs.find((v) => v.status === 'published');
  const draft = dr ? { version: dr.version, config: parse(dr.config), by: dr.by, at: dr.at } : null;
  const published = pb ? { version: pb.version, config: parse(pb.config), at: pb.pat, by: pb.pby, note: pb.note } : null;
  const editing = draft?.config ?? published?.config ?? DEFAULT_RULES;
  return { id: rs.id, name: rs.name, scope: rs.program ?? rs.degree ?? 'Whole college', batch: rs.batch, fromYearId: rs.from_year_id, programId: rs.program_id, degreeId: rs.degree_id, canEdit: await canDraft(tx, p, rs.program_id), canPublish: p.has('rules.publish'),
    draft, published, editing, history: vs.map((v) => ({ version: v.version, status: v.status, at: v.pat ?? v.at, by: v.pby ?? v.by, note: v.note })), plain: describe(published?.config ?? DEFAULT_RULES) };
}

async function mustDraft(tx: Tx, id: string, p: Perms): Promise<{ id: string; programId: string | null }> {
  const rs = (await tx.query<{ id: string; program_id: string | null }>('select id, program_id from acad.rule_sets where id = $1', [uuid.parse(id)])).rows[0];
  if (!rs) throw new AcademicsError('Rule set not found', 'not_found');
  if (!(await canDraft(tx, p, rs.program_id))) throw new AcademicsError('You are not allowed to change this rule set', 'forbidden');
  return { id: rs.id, programId: rs.program_id };
}

/** Saves the working draft. Published rules are never edited in place: a change is a new version. */
export async function saveDraft(tx: Tx, collegeId: string, userId: string, p: Perms, id: string, raw: unknown): Promise<number> {
  const cfg = rulesSchema.parse(raw); const rs = await mustDraft(tx, id, p);
  const d = (await tx.query<{ version: number }>(`select version from acad.rule_versions where rule_set_id = $1 and status = 'draft'`, [rs.id])).rows[0];
  if (d) { await tx.query(`update acad.rule_versions set config = $2::jsonb, created_by = $3, created_at = now() where rule_set_id = $1 and status = 'draft'`, [rs.id, JSON.stringify(cfg), userId]); return d.version; }
  const next = (await tx.query<{ n: number }>('select coalesce(max(version), 0) + 1 as n from acad.rule_versions where rule_set_id = $1', [rs.id])).rows[0]!.n;
  await tx.query(`insert into acad.rule_versions(college_id, rule_set_id, version, status, config, created_by) values ($1,$2,$3,'draft',$4::jsonb,$5)`, [collegeId, rs.id, next, JSON.stringify(cfg), userId]);
  return next;
}
export async function discardDraft(tx: Tx, p: Perms, id: string): Promise<void> {
  const rs = await mustDraft(tx, id, p);
  const published = (await tx.query(`select 1 from acad.rule_versions where rule_set_id = $1 and status = 'published'`, [rs.id])).rows.length > 0;
  await tx.query(`delete from acad.rule_versions where rule_set_id = $1 and status = 'draft'`, [rs.id]);
  if (!published) await tx.query('delete from acad.rule_sets where id = $1', [rs.id]); // a set that never went live is removed with its only draft
}

/** Makes the draft the version in force. Results already stored are not touched until someone recalculates them. */
export async function publish(tx: Tx, userId: string, p: Perms, id: string, raw: unknown): Promise<number> {
  if (!p.has('rules.publish')) throw new AcademicsError('Only the Principal or Registrar can publish rules', 'forbidden');
  const note = z.object({ note: z.string().trim().max(300).optional() }).parse(raw ?? {}).note;
  const d = (await tx.query<{ id: string; version: number; config: unknown }>(`select id, version, config from acad.rule_versions where rule_set_id = $1 and status = 'draft'`, [uuid.parse(id)])).rows[0];
  if (!d) throw new AcademicsError('There is no draft to publish', 'conflict');
  if (!rulesSchema.safeParse(d.config).success) throw new AcademicsError('The draft is not valid. Open it, check every field and save again.', 'invalid');
  await tx.query(`update acad.rule_versions set status = 'retired' where rule_set_id = $1 and status = 'published'`, [id]);
  await tx.query(`update acad.rule_versions set status = 'published', published_by = $2, published_at = now(), note = $3 where id = $1`, [d.id, userId, note ?? null]);
  return d.version;
}

// ---------------------------------------------------------------- try the rules on sample numbers
const sampleSchema = z.object({
  isLab: z.coerce.boolean().default(false), mid1: z.coerce.number().min(0).max(100).nullable().optional(), mid2: z.coerce.number().min(0).max(100).nullable().optional(), lab: z.coerce.number().min(0).max(100).nullable().optional(),
  external: z.coerce.number().min(0).max(100), attended: z.coerce.number().min(0).optional(), held: z.coerce.number().min(0).optional(), credits: z.coerce.number().min(0.5).max(30).default(3),
});
export interface Sample { internal: number | null; outcome: ReturnType<typeof courseOutcome> | null; attendance: { percent: number | null; standing: string } | null; sgpaIfOnlyThis: number | null; cgpaPercent: number | null }

/** Runs sample marks through a rule set (its draft if there is one, otherwise what is published) so the formulas can be checked before they go live. */
export async function trySample(tx: Tx, id: string, p: Perms, raw: unknown): Promise<Sample> {
  const s = sampleSchema.parse(raw); const d = await ruleSetDetail(tx, id, p); const r = d.editing;
  const internal = internalMarks(r, s.isLab, s.mid1 ?? null, s.mid2 ?? null, s.lab ?? null);
  const outcome = internal === null ? null : courseOutcome(r, internal, s.external);
  const attendance = s.held !== undefined && s.attended !== undefined ? { percent: attendancePercent(s.attended, s.held), standing: attendanceStanding(r, attendancePercent(s.attended, s.held)) } : null;
  const sem = outcome ? semesterOutcome(r, [{ credits: s.credits, points: outcome.points, passed: outcome.passed }]) : null;
  const c = sem ? cgpa(r, [sem]) : null;
  return { internal, outcome, attendance, sgpaIfOnlyThis: sem?.sgpa ?? null, cgpaPercent: c === null ? null : cgpaToPercent(r, c) };
}

// ---------------------------------------------------------------- apply published rules to stored results
export interface RecalcSummary { students: number; coursesChanged: number; semestersChanged: number; applied: boolean }
const recalcSchema = z.object({ programId: uuid, academicYearId: uuid, apply: z.coerce.boolean().default(false) });

/**
 * Recomputes internal marks, totals, grades, pass or fail and SGPA for one program and academic year with the rules in force for it.
 * Only courses that already have both internal and end-semester marks are touched. Without `apply` it only counts what would change.
 */
export async function recalculate(tx: Tx, collegeId: string, userId: string, p: Perms, raw: unknown): Promise<RecalcSummary> {
  const b = recalcSchema.parse(raw);
  if (!p.has('rules.manage')) throw new AcademicsError('You are not allowed to do that', 'forbidden');
  if (b.apply && !p.has('rules.publish')) throw new AcademicsError('Only the Principal or Registrar can recalculate results', 'forbidden');
  if (!(await tx.query('select 1 from acad.programs where id = $1', [b.programId])).rows[0]) throw new AcademicsError('Program not found', 'not_found');
  const rulesOf = new Map<string, Rules>();
  const rulesFor = async (batch: string): Promise<Rules> => { const hit = rulesOf.get(batch); if (hit) return hit; const r = (await effectiveRules(tx, b.programId, batch)).rules; rulesOf.set(batch, r); return r; };
  const rows = (await tx.query<{ id: string; student_id: string; batch: string; semester: number; mid1: number | null; mid2: number | null; lab: number | null; internal: number | null; external: number; credits: number; is_lab: boolean; total: number | null; grade: string | null; gp: number | null; status: string }>(
    `select r.id, r.student_id, s.academic_year_id as batch, r.semester, r.mid1::float8, r.mid2::float8, r.lab_internal::float8 as lab, r.internal_total::float8 as internal, r.external_marks::float8 as external, r.credits::float8,
            (c.course_type = 'lab') as is_lab, r.total_marks::float8 as total, r.grade, r.grade_points::float8 as gp, r.status
       from exam.course_results r join sis.students s on s.id = r.student_id join acad.courses c on c.id = r.course_id
      where s.program_id = $1 and r.academic_year_id = $2 and r.external_marks is not null and r.internal_total is not null`, [b.programId, b.academicYearId])).rows;
  let coursesChanged = 0; const bySem = new Map<string, { student: string; batch: string; semester: number; lines: { credits: number; points: number; passed: boolean }[] }>();
  for (const x of rows) {
    const rules = await rulesFor(x.batch);
    const fromTests = internalMarks(rules, x.is_lab, x.mid1, x.mid2, x.lab); const internal = fromTests ?? x.internal!;
    const o = courseOutcome(rules, internal, x.external); const status = x.status === 'absent' ? 'absent' : o.passed ? 'pass' : 'fail';
    const key = `${x.student_id}|${x.semester}`; const g = bySem.get(key) ?? { student: x.student_id, batch: x.batch, semester: x.semester, lines: [] };
    g.lines.push({ credits: x.credits, points: o.points, passed: status === 'pass' }); bySem.set(key, g);
    if (x.internal !== internal || x.total !== o.total || x.grade !== o.grade || x.gp !== o.points || x.status !== status) {
      coursesChanged += 1;
      if (b.apply) await tx.query('update exam.course_results set internal_total = $2, total_marks = $3, grade = $4, grade_points = $5, status = $6 where id = $1', [x.id, internal, o.total, o.grade, o.points, status]);
    }
  }
  let semestersChanged = 0;
  const cur = new Map((await tx.query<{ student_id: string; semester: number; sgpa: number; cr: number; ce: number; result: string }>(
    `select sr.student_id, sr.semester, sr.sgpa::float8, sr.credits_registered::float8 as cr, sr.credits_earned::float8 as ce, sr.result from exam.semester_results sr join sis.students s on s.id = sr.student_id where s.program_id = $1 and sr.academic_year_id = $2`, [b.programId, b.academicYearId])).rows.map((r) => [`${r.student_id}|${r.semester}`, r]));
  for (const [key, g] of bySem) {
    const have = cur.get(key); if (!have) continue; // a semester result that was never published is not created here
    const o = semesterOutcome(await rulesFor(g.batch), g.lines);
    if (have.sgpa !== o.sgpa || have.cr !== o.creditsRegistered || have.ce !== o.creditsEarned || have.result !== o.result) {
      semestersChanged += 1;
      if (b.apply) await tx.query('update exam.semester_results set sgpa = $3, credits_registered = $4, credits_earned = $5, result = $6 where student_id = $1 and semester = $2', [g.student, g.semester, o.sgpa, o.creditsRegistered, o.creditsEarned, o.result]);
    }
  }
  if (b.apply) {
    // ponytail: one audit row per program and year, naming the rule version of the newest batch recalculated; per-batch rows if auditors need them
    const v = (await tx.query<{ id: string | null }>(
      `select acad.rule_version_for($1, (select s.academic_year_id from sis.students s join acad.academic_years y on y.id = s.academic_year_id
                                          where s.id = any($2::uuid[]) order by y.starts_on desc limit 1)) as id`, [b.programId, [...new Set(rows.map((r) => r.student_id))]])).rows[0];
    await tx.query('insert into acad.rule_recalcs(college_id, program_id, academic_year_id, rule_version_id, courses_changed, semesters_changed, applied_by) values ($1,$2,$3,$4,$5,$6,$7)', [collegeId, b.programId, b.academicYearId, v?.id ?? null, coursesChanged, semestersChanged, userId]);
  }
  return { students: new Set(rows.map((r) => r.student_id)).size, coursesChanged, semestersChanged, applied: b.apply };
}
