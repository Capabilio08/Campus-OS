import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProgram, createYear } from '../src/modules/academics/service';
import { createApplication, setStatus } from '../src/modules/admissions/service';
import { MemoryFileStore } from '../src/modules/documents/file-store';
import {
  checklist, cleanFilename, documentHistory, downloadDocument, missingRequired, reviewDocument, saveType, sniffMime, uploadDocument,
} from '../src/modules/documents/service';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const ADMIN = '00000000-0000-0000-0000-0000000000c1';
const OTHER = '00000000-0000-0000-0000-0000000000c2';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));
const store = new MemoryFileStore();

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(64)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(64)]);

let db: PGlite; let collegeA = ''; let collegeB = ''; let appId = ''; let studentless = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try {
      const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) });
      await db.exec('commit'); return out;
    } catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: collegeA, userId: ADMIN }, fn);
const inB = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: collegeB, userId: OTHER }, fn);
const up = (typeCode: string, data: Buffer, name = 'file.pdf', id = appId) =>
  inA((tx) => uploadDocument(tx, store, collegeA, ADMIN, { entityType: 'application', entityId: id, typeCode, filename: name, data }));

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.users(id,email,full_name) values ('${OTHER}','o@x.in','Other Admin');
    select platform.bootstrap_college('T','col-a','College A','${ADMIN}','a@x.in','Admin One');
    select platform.bootstrap_college('T2','col-b','College B','${OTHER}','o@x.in','Other Admin');`);
  collegeA = (await db.query<{ id: string }>(`select id from platform.colleges where code='col-a'`)).rows[0]!.id;
  collegeB = (await db.query<{ id: string }>(`select id from platform.colleges where code='col-b'`)).rows[0]!.id;
  const year = await inA((tx) => createYear(tx, collegeA, { label: '2026-27', startsOn: '2026-06-01', endsOn: '2027-05-31' }));
  const prog = await inA((tx) => createProgram(tx, collegeA, { code: 'CSE', name: 'B.Tech CSE', durationYears: 4 }));
  appId = (await inA((tx) => createApplication(tx, pii, collegeA, ADMIN, { academicYearId: year, programId: prog, applicantName: 'Doc Tester', phone: '9100000001', score: 80 }))).id;
  studentless = '11111111-1111-4111-8111-111111111111';
});

describe('file sniffing and names', () => {
  it('identifies real types from content, not names', () => {
    expect(sniffMime(PDF)).toBe('application/pdf'); expect(sniffMime(JPEG)).toBe('image/jpeg'); expect(sniffMime(PNG)).toBe('image/png');
    expect(sniffMime(Buffer.from('<script>alert(1)</script>'))).toBeNull();
    expect(sniffMime(Buffer.alloc(0))).toBeNull();
  });
  it('cleans filenames and removes any path', () => {
    expect(cleanFilename('../../etc/passwd')).toBe('passwd');
    expect(cleanFilename('C:\\Users\\x\\mark sheet.pdf')).toBe('mark sheet.pdf');
    for (const nasty of ['<b>bad</b>.pdf', '"; rm -rf /', '..\\..\\x.pdf', 'a\u0000b.pdf']) expect(cleanFilename(nasty)).toMatch(/^[\w. -]+$/);
    expect(cleanFilename('...')).toBe('file');
  });
});

describe('uploading', () => {
  it('stores bytes in the file store and only metadata in the database', async () => {
    const r = await up('photo', JPEG, 'me.jpg');
    expect(r.version).toBe(1);
    const row = (await db.query<{ storage_key: string; mime: string; sha256: string }>(`select storage_key, mime, sha256 from docs.documents where id='${r.id}'`)).rows[0]!;
    expect(row.mime).toBe('image/jpeg'); expect(row.sha256).toHaveLength(64);
    expect(store.objects.get(row.storage_key)?.equals(JPEG)).toBe(true);
    expect(row.storage_key).toMatch(new RegExp(`^${collegeA}/application/${appId}/`));
  });
  it('rejects a disguised file, an empty file, an oversized file and an unknown type', async () => {
    await expect(up('photo', Buffer.from('not an image at all'), 'photo.jpg')).rejects.toMatchObject({ code: 'invalid' });
    await expect(up('photo', Buffer.alloc(0))).rejects.toMatchObject({ code: 'invalid' });
    await expect(up('photo', Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]))).rejects.toMatchObject({ code: 'invalid' });
    await expect(up('not_a_type', PDF)).rejects.toMatchObject({ code: 'invalid' });
  });
  it('rejects an entity that does not exist', async () => {
    await expect(up('photo', JPEG, 'x.jpg', studentless)).rejects.toMatchObject({ code: 'not_found' });
  });
  it('keeps every version and only the newest is current', async () => {
    const a = await up('marksheet_10', PDF, 'v1.pdf'); const b = await up('marksheet_10', PDF, 'v2.pdf');
    expect([a.version, b.version]).toEqual([1, 2]);
    const rows = (await db.query<{ version: number; is_current: boolean }>(`select version, is_current from docs.documents where type_code='marksheet_10' order by version`)).rows;
    expect(rows).toEqual([{ version: 1, is_current: false }, { version: 2, is_current: true }]);
  });
  it('leaves no database record when the file store fails', async () => {
    const broken = { put: async () => { throw new Error('disk full'); }, get: async () => Buffer.alloc(0) };
    await expect(inA((tx) => uploadDocument(tx, broken, collegeA, ADMIN, { entityType: 'application', entityId: appId, typeCode: 'id_proof', filename: 'id.png', data: PNG }))).rejects.toThrow(/disk full/);
    expect((await db.query(`select 1 from docs.documents where type_code='id_proof'`)).rows).toHaveLength(0);
  });
});

describe('review and the admissions gate', () => {
  it('lists the checklist with what is missing', async () => {
    const items = await inA((tx) => checklist(tx, 'application', appId));
    expect(items.find((i) => i.type.code === 'photo')?.document?.status).toBe('pending');
    expect(items.find((i) => i.type.code === 'id_proof')?.document).toBeNull();
    expect(await inA((tx) => missingRequired(tx, 'application', appId))).toEqual(expect.arrayContaining(['Government ID proof', 'Passport-size photograph', 'Class 10 marksheet']));
  });
  it('blocks "verified" until every required document is verified', async () => {
    await expect(inA((tx) => setStatus(tx, collegeA, ADMIN, appId, 'verified'))).rejects.toMatchObject({ code: 'conflict', message: expect.stringContaining('Required documents not verified') });
  });
  it('needs a reason to reject, then lets the registrar upload again', async () => {
    const photo = (await db.query<{ id: string }>(`select id from docs.documents where type_code='photo' and is_current`)).rows[0]!.id;
    await expect(inA((tx) => reviewDocument(tx, collegeA, ADMIN, photo, 'rejected'))).rejects.toMatchObject({ code: 'invalid' });
    await inA((tx) => reviewDocument(tx, collegeA, ADMIN, photo, 'rejected', 'Face not visible'));
    await expect(inA((tx) => reviewDocument(tx, collegeA, ADMIN, photo, 'verified'))).rejects.toMatchObject({ code: 'conflict' });
    const again = await up('photo', JPEG, 'me2.jpg');
    expect(again.version).toBe(2);
  });
  it('allows "verified" once all required documents are verified', async () => {
    await up('id_proof', PNG, 'id.png');
    const current = (await db.query<{ id: string }>(`select id from docs.documents where is_current and entity_id='${appId}'`)).rows;
    for (const d of current) await inA((tx) => reviewDocument(tx, collegeA, ADMIN, d.id, 'verified'));
    expect(await inA((tx) => missingRequired(tx, 'application', appId))).toEqual([]);
    await expect(inA((tx) => setStatus(tx, collegeA, ADMIN, appId, 'verified'))).resolves.toBeUndefined();
  });
  it('a college can change which documents are required', async () => {
    await inA((tx) => saveType(tx, collegeA, { code: 'photo', label: 'Passport-size photograph', appliesTo: 'application', required: false }));
    const t = (await db.query<{ required: boolean }>(`select required from docs.document_types where code='photo' and college_id='${collegeA}'`)).rows[0]!;
    expect(t.required).toBe(false);
  });
});

describe('downloads and history', () => {
  it('returns the same bytes, and logs who downloaded', async () => {
    const r = await up('transfer_certificate', PDF, 'tc.pdf');
    const got = await inA((tx) => downloadDocument(tx, store, collegeA, ADMIN, r.id));
    expect(got.data.equals(PDF)).toBe(true); expect(got).toMatchObject({ name: 'tc.pdf', mime: 'application/pdf' });
    const h = await inA((tx) => documentHistory(tx, r.id));
    expect(h.map((e) => e.kind)).toEqual(['uploaded', 'downloaded']);
    expect(h[1]!.actor).toBe('Admin One');
  });
  it('detects a stored file that was altered', async () => {
    const r = await up('transfer_certificate', PDF, 'tc.pdf');
    const key = (await db.query<{ storage_key: string }>(`select storage_key from docs.documents where id='${r.id}'`)).rows[0]!.storage_key;
    store.objects.set(key, Buffer.from('%PDF-tampered'));
    await expect(inA((tx) => downloadDocument(tx, store, collegeA, ADMIN, r.id))).rejects.toMatchObject({ code: 'conflict' });
  });
  it('history cannot be altered', async () => {
    await expect(db.exec(`update docs.document_events set note='x'`)).rejects.toThrow(/append-only/);
  });
});

describe('tenant isolation', () => {
  it('another college cannot list, review or download these documents', async () => {
    const any = (await db.query<{ id: string }>(`select id from docs.documents limit 1`)).rows[0]!.id;
    expect(await inB(async (tx) => (await tx.query('select id from docs.documents')).rows.length)).toBe(0);
    await expect(inB((tx) => downloadDocument(tx, store, collegeB, OTHER, any))).rejects.toMatchObject({ code: 'not_found' });
    await expect(inB((tx) => reviewDocument(tx, collegeB, OTHER, any, 'verified'))).rejects.toMatchObject({ code: 'not_found' });
  });
  it('each college has its own document types', async () => {
    expect(await inB(async (tx) => (await tx.query('select id from docs.document_types')).rows.length)).toBe(10); // five for applications, one profile photo each for students and staff, three for expenses
  });
});
