import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import type { FileStore } from './file-store';

export type DocErrorCode = 'not_found' | 'invalid' | 'conflict';
export class DocumentError extends Error {
  constructor(message: string, readonly code: DocErrorCode) { super(message); }
}

export const MAX_BYTES = 5 * 1024 * 1024;

/** Identify the real file type from its first bytes. A name or a browser-supplied type is never trusted. */
export function sniffMime(b: Buffer): 'application/pdf' | 'image/jpeg' | 'image/png' | null {
  if (b.length >= 5 && b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/** Keep letters, digits, dot, dash, underscore and space; drop any path. Used only for display. */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const cleaned = base.replace(/[^\w.\- ]+/g, '_').replace(/^\.+/, '').trim().slice(0, 150);
  return cleaned || 'file';
}

export const entitySchema = z.object({ entityType: z.enum(['application', 'student', 'staff', 'expense']), entityId: z.string().uuid() });
export const typeSchema = z.object({
  code: z.string().regex(/^[a-z0-9_]{2,40}$/),
  label: z.string().trim().min(2).max(120),
  appliesTo: z.enum(['application', 'student', 'staff']),
  required: z.boolean().default(false),
});

export interface DocType { id: string; code: string; label: string; applies_to: string; required: boolean }

export async function listTypes(tx: Tx, appliesTo?: string): Promise<DocType[]> {
  return (await tx.query<DocType>(
    `select id, code, label, applies_to, required from docs.document_types
      where ($1::text is null or applies_to = $1) order by required desc, label`, [appliesTo ?? null])).rows;
}

export async function saveType(tx: Tx, collegeId: string, raw: unknown): Promise<void> {
  const t = typeSchema.parse(raw);
  await tx.query(
    `insert into docs.document_types(college_id, code, label, applies_to, required) values ($1,$2,$3,$4,$5)
     on conflict (college_id, code, applies_to) do update set label = excluded.label, required = excluded.required`,
    [collegeId, t.code, t.label, t.appliesTo, t.required]);
}

async function event(tx: Tx, collegeId: string, documentId: string, kind: string, actor: string, note?: string) {
  await tx.query('insert into docs.document_events(college_id, document_id, kind, actor_id, note) values ($1,$2,$3,$4,$5)',
    [collegeId, documentId, kind, actor, note ?? null]);
}

async function assertEntity(tx: Tx, entityType: string, entityId: string): Promise<void> {
  const table = entityType === 'application' ? 'adm.applications' : entityType === 'staff' ? 'hr.staff' : entityType === 'expense' ? 'fin.expenses' : 'sis.students';
  const r = await tx.query(`select 1 from ${table} where id = $1`, [entityId]);
  if (r.rows.length === 0) throw new DocumentError(`That ${entityType} was not found`, 'not_found');
}

export interface UploadInput { entityType: 'application' | 'student' | 'staff' | 'expense'; entityId: string; typeCode: string; filename: string; data: Buffer }

/** Stores a new version. Older versions stay on record; only the newest is current. */
export async function uploadDocument(
  tx: Tx, store: FileStore, collegeId: string, actorId: string, raw: UploadInput,
): Promise<{ id: string; version: number }> {
  const ent = entitySchema.parse({ entityType: raw.entityType, entityId: raw.entityId });
  if (raw.data.length === 0) throw new DocumentError('The file is empty', 'invalid');
  if (raw.data.length > MAX_BYTES) throw new DocumentError('The file is larger than 5 MB', 'invalid');
  const mime = sniffMime(raw.data);
  if (!mime) throw new DocumentError('Only PDF, JPEG and PNG files are accepted', 'invalid');

  await assertEntity(tx, ent.entityType, ent.entityId);
  const type = await tx.query('select 1 from docs.document_types where code = $1 and applies_to = $2', [raw.typeCode, ent.entityType]);
  if (type.rows.length === 0) throw new DocumentError(`Unknown document type "${raw.typeCode}"`, 'invalid');

  const v = await tx.query<{ next: number }>(
    `select coalesce(max(version), 0) + 1 as next from docs.documents where entity_type = $1 and entity_id = $2 and type_code = $3`,
    [ent.entityType, ent.entityId, raw.typeCode]);
  const version = Number(v.rows[0]!.next);
  await tx.query(`update docs.documents set is_current = false where entity_type = $1 and entity_id = $2 and type_code = $3 and is_current`,
    [ent.entityType, ent.entityId, raw.typeCode]);

  const key = `${collegeId}/${ent.entityType}/${ent.entityId}/${randomUUID()}`;
  const sha256 = createHash('sha256').update(raw.data).digest('hex');
  const ins = await tx.query<{ id: string }>(
    `insert into docs.documents(college_id, entity_type, entity_id, type_code, version, original_name, mime, size_bytes, sha256, storage_key, uploaded_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
    [collegeId, ent.entityType, ent.entityId, raw.typeCode, version, cleanFilename(raw.filename), mime, raw.data.length, sha256, key, actorId]);
  const id = ins.rows[0]!.id;
  await store.put(key, raw.data); // if this throws, the transaction rolls back: no metadata without a file
  await event(tx, collegeId, id, 'uploaded', actorId, `Version ${version}`);
  return { id, version };
}

export interface DocRow {
  id: string; type_code: string; version: number; original_name: string; mime: string; size_bytes: number;
  status: string; review_note: string | null; created_at: string; reviewed_at: string | null; reviewer: string | null;
}
export interface ChecklistItem { type: DocType; document: DocRow | null }

/** Each document type for the entity, with its newest upload (if any). */
export async function checklist(tx: Tx, entityType: 'application' | 'student' | 'staff' | 'expense', entityId: string): Promise<ChecklistItem[]> {
  const types = await listTypes(tx, entityType);
  const docs = await tx.query<DocRow>(
    `select d.id, d.type_code, d.version, d.original_name, d.mime, d.size_bytes, d.status, d.review_note,
            d.created_at::text, d.reviewed_at::text, u.full_name as reviewer
       from docs.documents d left join platform.users u on u.id = d.reviewed_by
      where d.entity_type = $1 and d.entity_id = $2 and d.is_current`, [entityType, entityId]);
  const byType = new Map(docs.rows.map((d) => [d.type_code, d]));
  return types.map((type) => ({ type, document: byType.get(type.code) ?? null }));
}

export async function reviewDocument(
  tx: Tx, collegeId: string, actorId: string, documentId: string, decision: 'verified' | 'rejected', note?: string,
): Promise<void> {
  const cur = await tx.query<{ status: string; is_current: boolean }>('select status, is_current from docs.documents where id = $1 for update', [documentId]);
  const d = cur.rows[0];
  if (!d) throw new DocumentError('Document not found', 'not_found');
  if (!d.is_current) throw new DocumentError('A newer version has been uploaded; review that one', 'conflict');
  if (d.status !== 'pending') throw new DocumentError(`This document is already ${d.status}`, 'conflict');
  if (decision === 'rejected' && !note?.trim()) throw new DocumentError('Give a reason for rejecting', 'invalid');
  await tx.query(`update docs.documents set status = $2, review_note = $3, reviewed_by = $4, reviewed_at = now() where id = $1`,
    [documentId, decision, note?.trim() || null, actorId]);
  await event(tx, collegeId, documentId, decision, actorId, note);
}

/** Returns the file bytes and records who downloaded it. */
export async function downloadDocument(
  tx: Tx, store: FileStore, collegeId: string, actorId: string, documentId: string,
): Promise<{ data: Buffer; name: string; mime: string }> {
  const r = await tx.query<{ storage_key: string; original_name: string; mime: string; sha256: string }>(
    'select storage_key, original_name, mime, sha256 from docs.documents where id = $1', [documentId]);
  const d = r.rows[0];
  if (!d) throw new DocumentError('Document not found', 'not_found');
  const data = await store.get(d.storage_key);
  if (createHash('sha256').update(data).digest('hex') !== d.sha256) throw new DocumentError('The stored file no longer matches its fingerprint', 'conflict');
  await event(tx, collegeId, documentId, 'downloaded', actorId);
  return { data, name: d.original_name, mime: d.mime };
}

export async function documentHistory(tx: Tx, documentId: string) {
  return (await tx.query<{ kind: string; note: string | null; created_at: string; actor: string | null }>(
    `select e.kind, e.note, e.created_at::text, u.full_name as actor
       from docs.document_events e left join platform.users u on u.id = e.actor_id
      where e.document_id = $1 order by e.id`, [documentId])).rows;
}

/** Names of required document types that do not yet have a verified current document. */
export async function missingRequired(tx: Tx, entityType: 'application' | 'student' | 'staff' | 'expense', entityId: string): Promise<string[]> {
  const items = await checklist(tx, entityType, entityId);
  return items.filter((i) => i.type.required && i.document?.status !== 'verified').map((i) => i.type.label);
}

export interface PendingRow {
  id: string; type_label: string; original_name: string; version: number; created_at: string;
  entity_type: string; entity_id: string; subject: string | null; subject_ref: string | null;
}

/** Current documents waiting for review, oldest first, with who they belong to. */
export async function listPending(tx: Tx): Promise<PendingRow[]> {
  return (await tx.query<PendingRow>(
    `select d.id, t.label as type_label, d.original_name, d.version, d.created_at::text, d.entity_type, d.entity_id,
            a.applicant_name as subject, a.application_no as subject_ref
       from docs.documents d
       join docs.document_types t on t.code = d.type_code and t.applies_to = d.entity_type
       left join adm.applications a on d.entity_type = 'application' and a.id = d.entity_id
      where d.is_current and d.status = 'pending' order by d.created_at limit 200`)).rows;
}
