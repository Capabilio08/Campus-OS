import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { computeAuto, type AutoValue } from './sources';
import { TEMPLATES, dueDate, periodFor, templateOf, type Field, type Template } from './templates';

export type Status = 'draft' | 'in_review' | 'approved' | 'submitted';
export interface FilingRow { id: string; templateCode: string; name: string; authority: string; period: string; status: Status; dueOn: string | null; submittedOn: string | null; referenceNo: string | null; updatedAt: string }
export interface Detail extends FilingRow {
  template: Template; auto: Record<string, AutoValue>; entries: Record<string, unknown>; frozen: boolean;
  progress: { filled: number; total: number }; events: { action: string; note: string | null; actor: string; at: string }[];
}

const periodSchema = z.string().regex(/^[0-9]{4}-[0-9]{2}$/);
const createSchema = z.object({ templateCode: z.string().min(3).max(40), period: periodSchema, dueOn: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).optional() });
const uuid = z.string().uuid();

const row = (r: { id: string; template_code: string; period: string; status: Status; due_on: string | null; submitted_on: string | null; reference_no: string | null; updated_at: string }): FilingRow => {
  const t = templateOf(r.template_code);
  return { id: r.id, templateCode: r.template_code, name: t?.name ?? r.template_code, authority: t?.authority ?? '', period: r.period, status: r.status, dueOn: r.due_on, submittedOn: r.submitted_on, referenceNo: r.reference_no, updatedAt: r.updated_at };
};
const SELECT = `select id, template_code, period, status, due_on::text, submitted_on::text, reference_no, updated_at::text from reports.filings`;

export async function listFilings(tx: Tx): Promise<FilingRow[]> {
  return (await tx.query<Parameters<typeof row>[0]>(`${SELECT} order by period desc, template_code`)).rows.map(row);
}

/** One line per format for the year in progress and the one before it: what is due, and whether a filing has been started. */
export async function calendar(tx: Tx, now = new Date()) {
  const filings = await listFilings(tx);
  const current = periodFor(now); const y = Number(current.slice(0, 4)); const prev = `${y - 1}-${String(y % 100).padStart(2, '0')}`;
  return [prev, current].flatMap((period) => TEMPLATES.map((t) => {
    const f = filings.find((x) => x.templateCode === t.code && x.period === period);
    return { templateCode: t.code, name: t.name, authority: t.authority, period, dueOn: f?.dueOn ?? dueDate(t, period), filingId: f?.id ?? null, status: f?.status ?? null, verified: t.verified };
  }));
}

export async function createFiling(tx: Tx, collegeId: string, userId: string, body: unknown): Promise<string> {
  const b = createSchema.parse(body); const tpl = templateOf(b.templateCode);
  if (!tpl) throw new AcademicsError('That report format does not exist', 'not_found');
  const exists = await tx.query<{ id: string }>('select id from reports.filings where template_code = $1 and period = $2', [tpl.code, b.period]);
  if (exists.rows[0]) return exists.rows[0].id;
  const r = await tx.query<{ id: string }>('insert into reports.filings (college_id, template_code, period, due_on, prepared_by) values ($1, $2, $3, $4, $5) returning id', [collegeId, tpl.code, b.period, b.dueOn ?? dueDate(tpl, b.period), userId]);
  await event(tx, collegeId, r.rows[0]!.id, userId, 'created');
  return r.rows[0]!.id;
}

const manualFields = (t: Template): Field[] => t.sections.flatMap((s) => s.fields).filter((f) => f.kind !== 'auto');
const filled = (v: unknown): boolean => (Array.isArray(v) ? v.some((r) => r && typeof r === 'object' && Object.values(r as object).some((c) => String(c ?? '').trim() !== '')) : String(v ?? '').trim() !== '');

export async function filingDetail(tx: Tx, collegeId: string, id: string): Promise<Detail> {
  const r = (await tx.query<Parameters<typeof row>[0] & { snapshot: { auto: Record<string, AutoValue> } | null }>(`${SELECT.replace('updated_at::text', 'updated_at::text, snapshot')} where id = $1`, [uuid.parse(id)])).rows[0];
  if (!r) throw new AcademicsError('Report not found', 'not_found');
  const f = row(r); const tpl = templateOf(f.templateCode);
  if (!tpl) throw new AcademicsError('This report format is no longer available', 'not_found');
  const frozen = f.status === 'submitted' && !!r.snapshot;
  const keys = tpl.sections.flatMap((s) => s.fields).filter((x) => x.kind === 'auto').map((x) => x.auto!);
  const [auto, entries, events] = await Promise.all([
    frozen ? Promise.resolve(r.snapshot!.auto) : computeAuto(tx, { collegeId, period: f.period }, keys),
    tx.query<{ field_key: string; value: unknown }>('select field_key, value from reports.entries where filing_id = $1', [f.id]),
    tx.query<{ action: string; note: string | null; actor: string; at: string }>('select e.action, e.note, u.full_name as actor, e.at::text from reports.events e join platform.users u on u.id = e.actor where e.filing_id = $1 order by e.at desc', [f.id]),
  ]);
  const map = Object.fromEntries(entries.rows.map((e) => [e.field_key, e.value]));
  const man = manualFields(tpl);
  return { ...f, template: tpl, auto, entries: map, frozen, progress: { filled: man.filter((m) => filled(map[m.key])).length, total: man.length }, events: events.rows };
}

function clean(f: Field, v: unknown): unknown {
  if (f.kind === 'number') { if (v === '' || v == null) return ''; const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > 1e9) throw new AcademicsError(`${f.label} must be a number`, 'invalid'); return n; }
  if (f.kind === 'table') {
    if (!Array.isArray(v) || v.length > 200) throw new AcademicsError(`${f.label} has too many rows`, 'invalid');
    const cols = f.columns!.map((c) => c.key);
    return v.map((r) => Object.fromEntries(cols.map((k) => [k, String((r as Record<string, unknown>)?.[k] ?? '').trim().slice(0, 200)]))).filter((r) => Object.values(r).some(Boolean));
  }
  const max = f.kind === 'longtext' ? 4000 : 300; const s = String(v ?? '').trim();
  if (s.length > max) throw new AcademicsError(`${f.label} is too long (most ${max} characters)`, 'invalid');
  return s;
}

/** Saves only the fields that belong to the report's format. Anything else in the request is ignored. */
export async function saveEntries(tx: Tx, collegeId: string, userId: string, id: string, values: Record<string, unknown>): Promise<void> {
  const d = await filingDetail(tx, collegeId, id);
  if (d.status !== 'draft') throw new AcademicsError('Only a draft can be edited. Ask for it to be returned first.', 'conflict');
  const fields = new Map(manualFields(d.template).map((f) => [f.key, f]));
  for (const [k, raw] of Object.entries(values)) {
    const f = fields.get(k); if (!f) continue;
    const v = clean(f, raw);
    if (!filled(v)) { await tx.query('delete from reports.entries where filing_id = $1 and field_key = $2', [d.id, k]); continue; }
    await tx.query(`insert into reports.entries (college_id, filing_id, field_key, value, updated_by) values ($1, $2, $3, $4::jsonb, $5)
                    on conflict (filing_id, field_key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`, [collegeId, d.id, k, JSON.stringify(v), userId]);
  }
  await tx.query('update reports.filings set updated_at = now() where id = $1', [d.id]);
  await event(tx, collegeId, d.id, userId, 'saved');
}

const TRANSITIONS: Record<string, { from: Status[]; to: Status; needs: 'manage' | 'approve'; action: string }> = {
  send: { from: ['draft'], to: 'in_review', needs: 'manage', action: 'sent_for_review' },
  approve: { from: ['in_review'], to: 'approved', needs: 'approve', action: 'approved' },
  return: { from: ['in_review', 'approved'], to: 'draft', needs: 'approve', action: 'returned' },
  submit: { from: ['approved'], to: 'submitted', needs: 'approve', action: 'submitted' },
  reopen: { from: ['submitted'], to: 'draft', needs: 'approve', action: 'reopened' },
};
const moveSchema = z.object({ action: z.enum(['send', 'approve', 'return', 'submit', 'reopen']), note: z.string().trim().max(300).optional(), referenceNo: z.string().trim().max(80).optional(), submittedOn: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/).optional() });

export async function moveFiling(tx: Tx, collegeId: string, userId: string, perms: ReadonlySet<string>, id: string, body: unknown): Promise<void> {
  const b = moveSchema.parse(body); const t = TRANSITIONS[b.action]!;
  if (!perms.has(`reports.${t.needs}`)) throw new AcademicsError('You are not allowed to do that on a report', 'forbidden');
  const d = await filingDetail(tx, collegeId, id);
  if (!t.from.includes(d.status)) throw new AcademicsError(`A report that is ${d.status.replace('_', ' ')} cannot do that`, 'conflict');
  if (b.action === 'send' && d.progress.filled < d.progress.total) throw new AcademicsError(`${d.progress.total - d.progress.filled} fields still need an answer before this can go for review`, 'conflict');
  if (b.action === 'return' && !b.note) throw new AcademicsError('Say what needs to change', 'invalid');
  if (b.action === 'submit') {
    // freeze exactly what was sent, so later changes to student or staff records cannot alter a filed report
    await tx.query(`update reports.filings set status = 'submitted', snapshot = $2::jsonb, reference_no = $3, submitted_on = coalesce($4::date, current_date), decided_by = $5, updated_at = now() where id = $1`,
      [d.id, JSON.stringify({ auto: d.auto, frozenAt: new Date().toISOString() }), b.referenceNo ?? null, b.submittedOn ?? null, userId]);
  } else if (b.action === 'reopen') {
    await tx.query(`update reports.filings set status = 'draft', snapshot = null, submitted_on = null, decided_by = $2, updated_at = now() where id = $1`, [d.id, userId]);
  } else {
    await tx.query('update reports.filings set status = $2, decided_by = $3, updated_at = now() where id = $1', [d.id, t.to, b.action === 'send' ? null : userId]);
  }
  await event(tx, collegeId, d.id, userId, t.action, b.note);
}

async function event(tx: Tx, collegeId: string, filingId: string, actor: string, action: string, note?: string): Promise<void> {
  await tx.query('insert into reports.events (college_id, filing_id, actor, action, note) values ($1, $2, $3, $4, $5)', [collegeId, filingId, actor, action, note ?? null]);
}
