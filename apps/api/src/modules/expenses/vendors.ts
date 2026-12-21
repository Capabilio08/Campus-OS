import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { uuid } from '../ops/common';

const optional = (max: number) => z.string().trim().max(max).optional().transform((s) => s || undefined);
export const vendorSchema = z.object({
  name: z.string().trim().min(2).max(160), contactPerson: optional(120), phone: optional(20), email: z.string().trim().max(160).email().optional().or(z.literal('').transform(() => undefined)),
  gstin: z.string().trim().toUpperCase().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'GSTIN must be 15 characters, like 37ABCDE1234F1Z5').optional().or(z.literal('').transform(() => undefined)),
  address: optional(400), notes: optional(400),
});
export interface VendorRow { id: string; name: string; contactPerson: string | null; phone: string | null; email: string | null; gstin: string | null; address: string | null; notes: string | null; active: boolean; expenses: number; spent: number; lastPaid: string | null }

export async function listVendors(tx: Tx, f: { q?: string; active?: string } = {}): Promise<VendorRow[]> {
  const params: unknown[] = []; const w: string[] = [];
  if (f.q?.trim()) { params.push(`%${f.q.trim()}%`); w.push(`(v.name ilike $1 or v.gstin ilike $1 or v.contact_person ilike $1)`); }
  if (f.active === '1') w.push('v.active'); if (f.active === '0') w.push('not v.active');
  const r = await tx.query<{ id: string; name: string; contact_person: string | null; phone: string | null; email: string | null; gstin: string | null; address: string | null; notes: string | null; active: boolean; n: number; spent: number; last_paid: string | null }>(
    `select v.id, v.name, v.contact_person, v.phone, v.email, v.gstin, v.address, v.notes, v.active,
            count(e.id) filter (where e.status in ('submitted','finance_approved','approved','paid'))::int as n,
            coalesce(sum(coalesce(e.paid_amount, e.approved_amount, e.estimated_amount)) filter (where e.status in ('submitted','finance_approved','approved','paid')), 0)::float8 as spent,
            max(e.paid_on)::text as last_paid
       from fin.vendors v left join fin.expenses e on e.vendor_id = v.id ${w.length ? `where ${w.join(' and ')}` : ''} group by v.id order by v.active desc, v.name limit 500`, params);
  return r.rows.map((x) => ({ id: x.id, name: x.name, contactPerson: x.contact_person, phone: x.phone, email: x.email, gstin: x.gstin, address: x.address, notes: x.notes, active: x.active, expenses: x.n, spent: x.spent, lastPaid: x.last_paid }));
}
export async function vendorOptions(tx: Tx): Promise<{ id: string; name: string }[]> {
  return (await tx.query<{ id: string; name: string }>('select id, name from fin.vendors where active order by name')).rows;
}
const dupe = (e: unknown): never => { if (typeof e === 'object' && e && 'code' in e && (e as { code?: string }).code === '23505') throw new AcademicsError('A vendor with that name already exists', 'conflict'); throw e; };
export async function createVendor(tx: Tx, collegeId: string, body: unknown): Promise<string> {
  const b = vendorSchema.parse(body);
  try {
    return (await tx.query<{ id: string }>(`insert into fin.vendors(college_id, name, contact_person, phone, email, gstin, address, notes) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [collegeId, b.name, b.contactPerson ?? null, b.phone ?? null, b.email ?? null, b.gstin ?? null, b.address ?? null, b.notes ?? null])).rows[0]!.id;
  } catch (e) { return dupe(e); }
}
export async function updateVendor(tx: Tx, id: string, body: unknown): Promise<void> {
  const b = vendorSchema.parse(body);
  try {
    const r = await tx.query(`update fin.vendors set name=$2, contact_person=$3, phone=$4, email=$5, gstin=$6, address=$7, notes=$8 where id=$1 returning id`,
      [uuid.parse(id), b.name, b.contactPerson ?? null, b.phone ?? null, b.email ?? null, b.gstin ?? null, b.address ?? null, b.notes ?? null]);
    if (r.rows.length === 0) throw new AcademicsError('Vendor not found', 'not_found');
    await tx.query('update fin.expenses set vendor = $2 where vendor_id = $1', [uuid.parse(id), b.name]); // keep the name on past expenses in step
  } catch (e) { return dupe(e); }
}
export async function setVendorActive(tx: Tx, id: string, active: boolean): Promise<void> {
  const r = await tx.query('update fin.vendors set active = $2 where id = $1 returning id', [uuid.parse(id), active]);
  if (r.rows.length === 0) throw new AcademicsError('Vendor not found', 'not_found');
}
