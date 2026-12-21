import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';

export const PAGE_SIZE = 50;
export const uuid = z.string().uuid();
export interface Paged<T> { rows: T[]; total: number; page: number; pageSize: number }

/** A safe 1-based page number. */
export const pageOf = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? Math.min(100_000, Math.max(1, Math.floor(n))) : 1; };

export async function studentByAdmission(tx: Tx, admissionNo: string): Promise<{ id: string; full_name: string }> {
  const r = await tx.query<{ id: string; full_name: string }>('select id, full_name from sis.students where admission_no = $1', [admissionNo.trim().toUpperCase()]);
  if (!r.rows[0]) throw new AcademicsError(`No student has admission number ${admissionNo.trim().toUpperCase()}`, 'not_found');
  return r.rows[0];
}

export const notFound = (what: string): never => { throw new AcademicsError(`${what} not found`, 'not_found'); };
