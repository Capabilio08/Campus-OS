import 'reflect-metadata';
import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import multipart from '@fastify/multipart';
import { MemoryFileStore } from '../src/modules/documents/file-store';
import { PiiCrypto } from '../src/platform/pii';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { MemberError } from '../src/platform/members';
import type { Tx, TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const issuer = 'https://example.supabase.co/auth/v1';
const T = '00000000-0000-0000-0000-0000000000f1';
const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b1';
const RA = '00000000-0000-0000-0000-0000000000a2';
const U_ADMIN = '00000000-0000-0000-0000-0000000000c1';
const U_PLAIN = '00000000-0000-0000-0000-0000000000c2';

const calls: string[] = [];
const NEW_ID = '00000000-0000-0000-0000-0000000000e1';
const identity = {
  async inviteByEmail(email: string) {
    calls.push(email);
    if (email === 'taken@x.in') throw new MemberError('That email already has an account', 'exists');
    return { userId: NEW_ID };
  },
};
let db: PGlite;
const store = new MemoryFileStore();
let app: NestFastifyApplication;
let token: (sub: string) => Promise<string>;

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(migrations, f), 'utf8'));
  }
  await db.exec(`
    insert into platform.tenants(id,name) values ('${T}','T');
    insert into platform.colleges(id,tenant_id,code,name) values ('${A}','${T}','col-a','A'),('${B}','${T}','col-b','B');
    insert into platform.roles(id,college_id,code,name) values
      ('${RA}','${A}','admin','Admin'),('00000000-0000-0000-0000-0000000000b2','${B}','admin','Admin B'),
      ('00000000-0000-0000-0000-0000000000a3','${A}','viewer','Viewer');
    insert into platform.role_permissions(college_id,role_id,permission_code) values ('${A}','${RA}','platform.roles_read'),('${A}','${RA}','platform.members_read'),('${A}','${RA}','platform.members_write'),('${A}','${RA}','acad.manage'),('${A}','${RA}','admissions.read'),('${A}','${RA}','admissions.manage'),('${A}','${RA}','students.read'),('${A}','${RA}','documents.read'),('${A}','${RA}','documents.upload'),('${A}','${RA}','documents.verify'),('${A}','${RA}','acad.read');
    insert into platform.users(id,email,full_name) values ('${U_ADMIN}','a@x.in','A'),('${U_PLAIN}','p@x.in','P');
    insert into platform.memberships(college_id,user_id,role_id) values
      ('${A}','${U_ADMIN}','${RA}'),('${A}','${U_PLAIN}','00000000-0000-0000-0000-0000000000a3');
  `);
  const runner: TxRunner = {
    async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
      await db.exec('begin; set local role erp_app;');
      try {
        const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) });
        await db.exec('commit');
        return out;
      } catch (e) { await db.exec('rollback'); throw e; }
    },
  };
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256', use: 'sig' }] });
  token = (sub) => new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setSubject(sub)
    .setIssuer(issuer).setAudience('authenticated').setIssuedAt().setExpirationTime('5m').sign(privateKey);

  app = await NestFactory.create<NestFastifyApplication>(AppModule.register({ runner, jwks, issuer }, { admin: identity, redirectTo: 'http://localhost:3000/auth/confirm' }, new PiiCrypto(randomBytes(32).toString('base64')), store), new FastifyAdapter(), { logger: false });
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024 + 1, files: 1 } });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => { await app.close(); });

const get = async (url: string, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url, headers });

describe('HTTP', () => {
  it('401 without a token', async () => {
    expect((await get('/v1/me', {})).statusCode).toBe(401);
  });
  it('/v1/me lists the caller colleges', async () => {
    const res = await get('/v1/me', { authorization: `Bearer ${await token(U_ADMIN)}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.colleges).toEqual([{ collegeId: A, collegeName: 'A', roleCode: 'admin' }]);
  });
  it('/v1/roles needs X-College (403) and a membership there', async () => {
    const h = { authorization: `Bearer ${await token(U_ADMIN)}` };
    expect((await get('/v1/roles', h)).statusCode).toBe(403);
    expect((await get('/v1/roles', { ...h, 'x-college': B })).statusCode).toBe(403);
  });
  it('/v1/roles returns only the caller college roles when permitted', async () => {
    const res = await get('/v1/roles', { authorization: `Bearer ${await token(U_ADMIN)}`, 'x-college': A });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.map((r: { code: string }) => r.code)).toEqual(['admin', 'viewer']);
  });
  it('403 for a member lacking the permission', async () => {
    const res = await get('/v1/roles', { authorization: `Bearer ${await token(U_PLAIN)}`, 'x-college': A });
    expect(res.statusCode).toBe(403);
  });
  it('403 for a malformed X-College', async () => {
    const res = await get('/v1/roles', { authorization: `Bearer ${await token(U_ADMIN)}`, 'x-college': 'nope' });
    expect(res.statusCode).toBe(403);
  });
});

const post = async (url: string, headers: Record<string, string>, payload: unknown) =>
  app.inject({ method: 'POST', url, headers, payload: payload as object });

describe('member invites', () => {
  const body = { email: 'New.Teacher@x.in', fullName: 'New Teacher', roleCode: 'viewer' };

  it('an admin can invite, and the person then appears in the member list', async () => {
    const h = { authorization: `Bearer ${await token(U_ADMIN)}`, 'x-college': A };
    const res = await post('/v1/members/invite', h, body);
    expect(res.statusCode).toBe(201);
    expect(calls).toContain('New.Teacher@x.in');
    const list = await get('/v1/members', h);
    const row = list.json().data.find((m: { user_id: string }) => m.user_id === NEW_ID);
    expect(row).toMatchObject({ email: 'new.teacher@x.in', role_code: 'viewer', status: 'active' });
  });
  it('a member without members_write cannot invite', async () => {
    const h = { authorization: `Bearer ${await token(U_PLAIN)}`, 'x-college': A };
    expect((await post('/v1/members/invite', h, body)).statusCode).toBe(403);
  });
  it('rejects bad input before contacting the identity service', async () => {
    const h = { authorization: `Bearer ${await token(U_ADMIN)}`, 'x-college': A };
    const before = calls.length;
    expect((await post('/v1/members/invite', h, { ...body, email: 'not-an-email' })).statusCode).toBe(400);
    expect((await post('/v1/members/invite', h, { ...body, roleCode: 'ghost_role' })).statusCode).toBe(400);
    expect(calls.length).toBe(before);
  });
  it('returns 409 when the email already has an account', async () => {
    const h = { authorization: `Bearer ${await token(U_ADMIN)}`, 'x-college': A };
    expect((await post('/v1/members/invite', h, { ...body, email: 'taken@x.in' })).statusCode).toBe(409);
  });
});

describe('admissions over HTTP', () => {
  let admin: Record<string, string>; let plain: Record<string, string>;
  let yearId = ''; let progId = ''; let appId = '';
  beforeAll(async () => {
    admin = { authorization: `Bearer ${await token(U_ADMIN)}`, 'x-college': A };
    plain = { authorization: `Bearer ${await token(U_PLAIN)}`, 'x-college': A };
  });
  const data = (res: { json: () => { data: unknown } }) => res.json().data as Record<string, any>;

  it('sets up a year, a program and seats', async () => {
    const y = await post('/v1/academics/years', admin, { label: '2026-27', startsOn: '2026-06-01', endsOn: '2027-05-31' });
    expect(y.statusCode).toBe(201); yearId = data(y).id;
    const p = await post('/v1/academics/programs', admin, { code: 'CSE', name: 'B.Tech CSE', durationYears: 4 });
    expect(p.statusCode).toBe(201); progId = data(p).id;
    const s = await app.inject({ method: 'PUT', url: '/v1/academics/seats', headers: admin, payload: { programId: progId, academicYearId: yearId, seats: 1 } });
    expect(s.statusCode).toBe(200);
    expect((await post('/v1/academics/programs', admin, { code: 'CSE', name: 'Again', durationYears: 4 })).statusCode).toBe(409);
  });
  it('blocks a member without the permission and rejects bad input', async () => {
    expect((await post('/v1/academics/programs', plain, { code: 'ECE', name: 'x y', durationYears: 4 })).statusCode).toBe(403);
    expect((await get('/v1/admissions/applications', plain)).statusCode).toBe(403);
    expect((await post('/v1/admissions/applications', admin, { applicantName: 'No Phone' })).statusCode).toBe(400);
  });
  it('runs apply, verify, allot, accept, enrol, and shows the student', async () => {
    const created = await post('/v1/admissions/applications', admin, {
      academicYearId: yearId, programId: progId, applicantName: 'Meera Nair', phone: '+91 98765 43210', score: 91, guardianName: 'S Nair', guardianPhone: '9876500000' });
    expect(created.statusCode).toBe(201); appId = data(created).id;
    expect((await post('/v1/admissions/applications', admin, { academicYearId: yearId, programId: progId, applicantName: 'Dup', phone: '9876543210' })).statusCode).toBe(409);

    const list = await get('/v1/admissions/applications?q=98765%2043210', admin);
    expect(data(list)[0]).toMatchObject({ applicant_name: 'Meera Nair', phone: '******3210', status: 'submitted' });
    expect(JSON.stringify(list.json())).not.toContain('9876543210');

    expect((await post(`/v1/admissions/applications/${appId}/status`, admin, { to: 'verified' })).statusCode).toBe(201);
    expect((await post(`/v1/admissions/applications/${appId}/enrol`, admin, {})).statusCode).toBe(409);
    const allot = await post('/v1/admissions/allot', admin, { programId: progId, academicYearId: yearId });
    expect(data(allot)).toMatchObject({ offered: 1, waitlisted: 0 });
    expect((await post(`/v1/admissions/applications/${appId}/status`, admin, { to: 'accepted' })).statusCode).toBe(201);
    const enrolled = await post(`/v1/admissions/applications/${appId}/enrol`, admin, {});
    expect(data(enrolled).admissionNo).toBe('26CSE0001');

    const student = await get(`/v1/students/${data(enrolled).studentId}`, admin);
    expect(data(student)).toMatchObject({ full_name: 'Meera Nair', student_phone: '9876543210', admission_no: '26CSE0001' });
    const hist = await get(`/v1/admissions/applications/${appId}`, admin);
    expect(data(hist).history.map((h: { to_status: string }) => h.to_status)).toEqual(['submitted', 'verified', 'offered', 'accepted', 'enrolled']);
  });
  it('returns 404 for an unknown student and 400 for a malformed id', async () => {
    expect((await get('/v1/students/11111111-1111-4111-8111-111111111111', admin)).statusCode).toBe(404);
    expect((await get('/v1/students/not-an-id', admin)).statusCode).toBe(400);
  });
});

function multipartBody(fields: Record<string, string>, file: { name: string; data: Buffer; type: string }) {
  const b = `----t${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = Object.entries(fields).map(([k, v]) => Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`), file.data, Buffer.from(`\r\n--${b}--\r\n`));
  return { payload: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${b}` };
}

describe('documents over HTTP', () => {
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF');
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(48)]);
  let admin: Record<string, string>; let plain: Record<string, string>; let appId = '';
  const data = (res: { json: () => { data: unknown } }) => res.json().data as Record<string, any>;
  const upload = (headers: Record<string, string>, typeCode: string, file: Buffer, name: string, entityId = appId) => {
    const m = multipartBody({ entityType: 'application', entityId, typeCode }, { name, data: file, type: 'application/pdf' });
    return app.inject({ method: 'POST', url: '/v1/documents/upload', headers: { ...headers, 'content-type': m.contentType }, payload: m.payload });
  };

  beforeAll(async () => {
    admin = { authorization: `Bearer ${await token(U_ADMIN)}`, 'x-college': A };
    plain = { authorization: `Bearer ${await token(U_PLAIN)}`, 'x-college': A };
    await db.exec(`select platform.seed_document_types('${A}')`);
    const y = data(await post('/v1/academics/years', admin, { label: '2027-28', startsOn: '2027-06-01', endsOn: '2028-05-31' })).id;
    const p = data(await post('/v1/academics/programs', admin, { code: 'ECE', name: 'B.Tech ECE', durationYears: 4 })).id;
    appId = data(await post('/v1/admissions/applications', admin, { academicYearId: y, programId: p, applicantName: 'Doc Person', phone: '9812345678', score: 77 })).id;
  });

  it('refuses an upload from someone without permission', async () => {
    expect((await upload(plain, 'photo', JPEG, 'a.jpg')).statusCode).toBe(403);
  });
  it('rejects a text file pretending to be a PDF, and a request that is not multipart', async () => {
    expect((await upload(admin, 'photo', Buffer.from('hello, I am not a pdf'), 'x.pdf')).statusCode).toBe(400);
    expect((await post('/v1/documents/upload', admin, { a: 1 })).statusCode).toBe(400);
  });
  it('uploads, lists a checklist, downloads the same bytes with safe headers', async () => {
    const up = await upload(admin, 'photo', JPEG, '../../me.jpg');
    expect(up.statusCode).toBe(201); expect(data(up).version).toBe(1);
    const list = await get(`/v1/documents/checklist?entityType=application&entityId=${appId}`, admin);
    const photo = data(list).find((i: any) => i.type.code === 'photo');
    expect(photo.document).toMatchObject({ status: 'pending', original_name: 'me.jpg', mime: 'image/jpeg' });
    expect(data(list).find((i: any) => i.type.code === 'id_proof').document).toBeNull();

    const dl = await get(`/v1/documents/${photo.document.id}/download`, admin);
    expect(dl.statusCode).toBe(200);
    expect(dl.rawPayload.equals(JPEG)).toBe(true);
    expect(dl.headers['content-type']).toBe('image/jpeg');
    expect(String(dl.headers['content-disposition'])).toContain('attachment');
    expect(dl.headers['x-content-type-options']).toBe('nosniff');
    expect((await get(`/v1/documents/${photo.document.id}/download`, plain)).statusCode).toBe(403);
  });
  it('holds "verified" until the required documents are verified, then allows it', async () => {
    const stop = await post(`/v1/admissions/applications/${appId}/status`, admin, { to: 'verified' });
    expect(stop.statusCode).toBe(409);
    expect(stop.json().message).toContain('Required documents not verified');
    for (const t of ['marksheet_10', 'id_proof']) expect((await upload(admin, t, PDF, `${t}.pdf`)).statusCode).toBe(201);
    const items = data(await get(`/v1/documents/checklist?entityType=application&entityId=${appId}`, admin));
    for (const i of items.filter((x: any) => x.type.required)) {
      expect((await post(`/v1/documents/${i.document.id}/review`, admin, { decision: 'verified' })).statusCode).toBe(201);
    }
    expect((await post(`/v1/admissions/applications/${appId}/status`, admin, { to: 'verified' })).statusCode).toBe(201);
  });
  it('lists documents waiting for review for a reviewer only', async () => {
    const q = await app.inject({ method: 'GET', url: '/v1/documents/pending', headers: admin });
    expect(q.statusCode).toBe(200);
    expect((await get('/v1/documents/pending', plain)).statusCode).toBe(403);
  });
  it('shows document figures on the dashboard', async () => {
    const d = data(await get('/v1/insights/documents', admin));
    expect(d.byStatus.verified).toBeGreaterThanOrEqual(3);
    expect(d.byType.find((t: any) => t.label === 'Government ID proof')).toMatchObject({ required: true, verified: 1 });
    expect((await get('/v1/insights/documents', plain)).statusCode).toBe(403);
  });
});

describe('academics over HTTP', () => {
  const TEACHER = '22222222-2222-4222-8222-2222222222a1';
  let admin: Record<string, string>; let plain: Record<string, string>;
  const data = (res: { json: () => { data: unknown } }) => res.json().data as Record<string, any>;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    admin = { authorization: `Bearer ${await token(U_ADMIN)}`, 'x-college': A };
    plain = { authorization: `Bearer ${await token(U_PLAIN)}`, 'x-college': A };
    await db.exec(`
      insert into platform.roles(college_id,code,name) values ('${A}','faculty','Faculty');
      insert into platform.users(id,email,full_name) values ('${TEACHER}','t@x.in','Dr Teacher');
      insert into platform.memberships(college_id,user_id,role_id) select '${A}','${TEACHER}',id from platform.roles where college_id='${A}' and code='faculty';`);
    ids.year = data(await post('/v1/academics/years', admin, { label: '2028-29', startsOn: '2028-06-01', endsOn: '2029-05-31' })).id;
    ids.prog = data(await post('/v1/academics/programs', admin, { code: 'MEC', name: 'B.Tech Mechanical', durationYears: 4 })).id;
  });

  it('refuses people without academic permissions', async () => {
    expect((await get('/v1/academics/courses', plain)).statusCode).toBe(403);
    expect((await post('/v1/academics/courses', plain, { code: 'ME101', title: 'Statics', credits: 3 })).statusCode).toBe(403);
  });
  it('rejects invalid input with 400 and duplicates with 409', async () => {
    expect((await post('/v1/academics/courses', admin, { code: 'bad code', title: 'x', credits: 3 })).statusCode).toBe(400);
    const ok1 = await post('/v1/academics/courses', admin, { code: 'ME101', title: 'Engineering Mechanics', credits: 3, lectureHours: 3 });
    expect(ok1.statusCode).toBe(201); ids.course = data(ok1).id;
    expect((await post('/v1/academics/courses', admin, { code: 'ME101', title: 'Again', credits: 3 })).statusCode).toBe(409);
    ids.course2 = data(await post('/v1/academics/courses', admin, { code: 'ME102', title: 'Thermodynamics', credits: 3, lectureHours: 3 })).id;
  });
  it('builds a curriculum and totals the credits', async () => {
    for (const c of [ids.course, ids.course2]) {
      expect((await post('/v1/academics/curriculum', admin, { programId: ids.prog, regulation: 'R28', semester: 1, courseId: c })).statusCode).toBe(201);
    }
    const plan = data(await get(`/v1/academics/curriculum?programId=${ids.prog}&regulation=R28`, admin));
    expect(plan.totalCredits).toBe(6);
    expect(data(await get(`/v1/academics/curriculum/regulations?programId=${ids.prog}`, admin))).toEqual(['R28']);
  });
  it('creates a section, offers courses, and refuses a clash with a plain message', async () => {
    const sec = await post('/v1/academics/sections', admin, { programId: ids.prog, academicYearId: ids.year, semester: 1, name: 'A' });
    expect(sec.statusCode).toBe(201); ids.section = data(sec).id;
    expect((await get('/v1/academics/faculty', admin)).json().data.map((f: any) => f.full_name)).toContain('Dr Teacher');
    ids.off1 = data(await post('/v1/academics/offerings', admin, { sectionId: ids.section, courseId: ids.course, facultyId: TEACHER })).id;
    ids.off2 = data(await post('/v1/academics/offerings', admin, { sectionId: ids.section, courseId: ids.course2, facultyId: TEACHER })).id;
    expect((await post('/v1/academics/timetable/slots', admin, { offeringId: ids.off1, weekday: 1, period: 1, room: 'R1' })).statusCode).toBe(201);
    const clash = await post('/v1/academics/timetable/slots', admin, { offeringId: ids.off2, weekday: 1, period: 1 });
    expect(clash.statusCode).toBe(409);
    expect(clash.json().message).toContain('already has ME101');
    expect((await post('/v1/academics/timetable/slots', admin, { offeringId: ids.off2, weekday: 9, period: 1 })).statusCode).toBe(400);
  });
  it('shows the week and the dashboard, and returns 404 for an unknown section', async () => {
    const week = data(await get(`/v1/academics/timetable?sectionId=${ids.section}`, admin));
    expect(week).toHaveLength(1); expect(week[0]).toMatchObject({ weekday: 1, period: 1, course_code: 'ME101' });
    const ins = data(await get('/v1/academics/insights', admin));
    expect(ins.counts.sections).toBeGreaterThanOrEqual(1);
    expect(ins.unscheduled.map((u: any) => u.course)).toEqual(expect.arrayContaining(['ME102']));
    expect((await get('/v1/academics/sections/33333333-3333-4333-8333-333333333333', admin)).statusCode).toBe(404);
    expect((await get('/v1/academics/timetable', admin)).statusCode).toBe(400);
  });
});

describe('student profile over HTTP', () => {
  let admin: Record<string, string>; let plain: Record<string, string>; let student = '';
  const data = (res: { json: () => { data: unknown } }) => res.json().data as Record<string, any>;

  beforeAll(async () => {
    admin = { authorization: `Bearer ${await token(U_ADMIN)}`, 'x-college': A };
    plain = { authorization: `Bearer ${await token(U_PLAIN)}`, 'x-college': A };
    await db.exec(`
      insert into platform.role_permissions(college_id,role_id,permission_code) values
        ('${A}','${RA}','fees.read'),('${A}','${RA}','students.remark'),('${A}','${RA}','hr.read');`);
    const list = await get('/v1/students?q=Meera', admin);
    student = data(list).rows[0].id;
  });

  it('tells the web app what the caller may do', async () => {
    expect(data(await get('/v1/access', admin)).permissions).toEqual(expect.arrayContaining(['students.read', 'fees.read', 'students.remark']));
    expect(data(await get('/v1/access', plain)).permissions).toEqual([]);
  });
  it('shows the profile tabs to an authorised person and refuses everyone else', async () => {
    for (const tab of ['academics', 'attendance', 'campus', 'performance', 'remarks']) {
      expect((await get(`/v1/students/${student}/${tab}`, admin)).statusCode, tab).toBe(200);
      expect((await get(`/v1/students/${student}/${tab}`, plain)).statusCode, tab).toBe(403);
    }
    expect((await get(`/v1/students/${student}/fees`, admin)).statusCode).toBe(200);
    expect((await get(`/v1/students/${student}/fees`, plain)).statusCode).toBe(403);
  });
  it('rejects a bad student id with 400 and an unknown one with 404', async () => {
    expect((await get('/v1/students/not-an-id/academics', admin)).statusCode).toBe(400);
    expect((await get('/v1/students/44444444-4444-4444-8444-444444444444/academics', admin)).statusCode).toBe(404);
  });
  it('lets an authorised person add a remark, then lists it with its author', async () => {
    expect((await post(`/v1/students/${student}/remarks`, plain, { category: 'general', sentiment: 'neutral', body: 'Should not be saved.' })).statusCode).toBe(403);
    expect((await post(`/v1/students/${student}/remarks`, admin, { category: 'achievement', sentiment: 'positive', body: 'Won the departmental quiz.' })).statusCode).toBe(201);
    expect((await post(`/v1/students/${student}/remarks`, admin, { category: 'achievement', sentiment: 'positive', body: 'x' })).statusCode).toBe(400);
    const list = data(await get(`/v1/students/${student}/remarks`, admin)) as any[];
    expect(list[0]).toMatchObject({ body: 'Won the departmental quiz.', category: 'achievement', author_role: 'admin' });
  });
  it('searches students and staff for the header bar, and refuses someone with no access', async () => {
    const r = data(await get('/v1/search?q=Meera', admin));
    expect(r.students.map((s: any) => s.full_name)).toContain('Meera Nair');
    expect(r.students[0]).toHaveProperty('year_of_study');
    expect(data(await get('/v1/search?q=m', admin))).toEqual({ students: [], staff: [] }); // one character is too short
    expect((await get('/v1/search?q=Meera', plain)).statusCode).toBe(403);
  });
});
