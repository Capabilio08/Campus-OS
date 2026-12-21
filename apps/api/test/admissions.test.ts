import { PGlite } from '@electric-sql/pglite';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createProgram, createYear, setSeats } from '../src/modules/academics/service';
import {
  AdmissionError, applicationHistory, createApplication, enrol, listApplications, runAllotment, setStatus, type ApplicationInput,
} from '../src/modules/admissions/service';
import { getStudent, listStudents } from '../src/modules/students/service';
import { PiiCrypto } from '../src/platform/pii';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const T = '00000000-0000-0000-0000-0000000000f1';
const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b1';
const U = '00000000-0000-0000-0000-0000000000c1';
const pii = new PiiCrypto(randomBytes(32).toString('base64'));

let db: PGlite;
let yearId: string; let progId: string;
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try {
      const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) });
      await db.exec('commit'); return out;
    } catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: U }, fn);

let phoneSeq = 9000000000;
const apply = (over: Partial<ApplicationInput> = {}) =>
  inA((tx) => createApplication(tx, pii, A, U, {
    academicYearId: yearId, programId: progId, applicantName: 'Applicant', phone: String(phoneSeq++),
    score: 80, ...over }));
const status = async (id: string) =>
  (await inA(async (tx) => (await tx.query<{ status: string; merit_rank: number | null }>(
    'select status, merit_rank from adm.applications where id=$1', [id])).rows[0]))!;
const verify = (id: string) => inA((tx) => setStatus(tx, A, U, id, 'verified'));

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.tenants(id,name) values ('${T}','T');
    insert into platform.colleges(id,tenant_id,code,name) values ('${A}','${T}','col-a','A'),('${B}','${T}','col-b','B');
    insert into platform.users(id,email,full_name) values ('${U}','u@x.in','Registrar One');`);
  yearId = await inA((tx) => createYear(tx, A, { label: '2026-27', startsOn: '2026-06-01', endsOn: '2027-05-31' }));
  progId = await inA((tx) => createProgram(tx, A, { code: 'CSE', name: 'B.Tech Computer Science', durationYears: 4 }));
});

describe('applications', () => {
  it('numbers applications per year and stores the phone encrypted', async () => {
    const a = await apply({ phone: '9876500001' });
    const b = await apply({ phone: '9876500002' });
    expect(a.applicationNo).toMatch(/^APP-2026-27-\d{4}$/);
    expect(Number(b.applicationNo.slice(-4))).toBe(Number(a.applicationNo.slice(-4)) + 1);
    const raw = (await db.query<{ phone_enc: string }>(`select phone_enc from adm.applications where id='${a.id}'`)).rows[0]!.phone_enc;
    expect(raw).not.toContain('9876500001');
    expect(pii.decrypt(raw)).toBe('9876500001');
  });
  it('lists with the phone masked and finds by phone number', async () => {
    await apply({ phone: '9876500010', applicantName: 'Findable Person' });
    const rows = await inA((tx) => listApplications(tx, pii, { q: '98765 00010' }));
    expect(rows.map((r) => r.applicant_name)).toEqual(['Findable Person']);
    expect(rows[0]!.phone).toBe('******0010');
  });
  it('rejects a second application from the same phone for the same program and year', async () => {
    await apply({ phone: '9876500020' });
    await expect(apply({ phone: '+91 98765 00020' })).rejects.toMatchObject({ code: 'duplicate' });
  });
  it('rejects an invalid phone number and an unknown program', async () => {
    await expect(apply({ phone: '12345' })).rejects.toMatchObject({ code: 'invalid' });
    await expect(apply({ programId: '11111111-1111-4111-8111-111111111111' })).rejects.toMatchObject({ code: 'invalid' });
  });
});

describe('status rules', () => {
  it('needs a score to verify, and a reason to reject', async () => {
    const a = await apply({ score: undefined });
    await expect(verify(a.id)).rejects.toMatchObject({ code: 'invalid' });
    await expect(inA((tx) => setStatus(tx, A, U, a.id, 'rejected'))).rejects.toMatchObject({ code: 'invalid' });
    await inA((tx) => setStatus(tx, A, U, a.id, 'rejected', 'Documents incomplete'));
    expect((await status(a.id)).status).toBe('rejected');
  });
  it('refuses moves that skip steps or are set only by the system', async () => {
    const a = await apply();
    await expect(inA((tx) => setStatus(tx, A, U, a.id, 'offered'))).rejects.toMatchObject({ code: 'conflict' });
    await expect(inA((tx) => setStatus(tx, A, U, a.id, 'enrolled'))).rejects.toMatchObject({ code: 'conflict' });
  });
  it('keeps a permanent history', async () => {
    const a = await apply(); await verify(a.id);
    const h = await inA((tx) => applicationHistory(tx, a.id));
    expect(h.map((e) => e.to_status)).toEqual(['submitted', 'verified']);
    await expect(db.exec(`update adm.application_events set note='x'`)).rejects.toThrow(/append-only/);
  });
});

describe('merit, allotment and enrolment', () => {
  it('ranks by score, offers the seats to the best, waitlists the rest', async () => {
    const prog = await inA((tx) => createProgram(tx, A, { code: 'ECE', name: 'B.Tech Electronics', durationYears: 4 }));
    await inA((tx) => setSeats(tx, A, { programId: prog, academicYearId: yearId, seats: 2 }));
    const mk = (name: string, score: number) => apply({ programId: prog, applicantName: name, score });
    const top = await mk('Top', 95); const bcA = await mk('Second', 90);
    const bcB = await mk('Third', 85); const low = await mk('Low', 60);
    for (const x of [top, bcA, bcB, low]) await verify(x.id);

    const summary = await inA((tx) => runAllotment(tx, A, U, prog, yearId));
    expect(summary).toMatchObject({ offered: 2, waitlisted: 2 });
    expect(await status(top.id)).toMatchObject({ status: 'offered', merit_rank: 1 });
    expect(await status(bcA.id)).toMatchObject({ status: 'offered', merit_rank: 2 });
    expect((await status(bcB.id)).status).toBe('waitlisted');
    expect((await status(low.id)).status).toBe('waitlisted');

    // The second offer is declined: the seat frees and the next run offers it to the best waitlisted candidate.
    await inA((tx) => setStatus(tx, A, U, bcA.id, 'declined', 'Joined elsewhere'));
    const again = await inA((tx) => runAllotment(tx, A, U, prog, yearId));
    expect(again.offered).toBe(1);
    expect(await status(bcB.id)).toMatchObject({ status: 'offered' });
    expect((await status(low.id)).status).toBe('waitlisted');
  });
  it('will not allot without a seat matrix', async () => {
    const prog = await inA((tx) => createProgram(tx, A, { code: 'MECH', name: 'Mechanical', durationYears: 4 }));
    await expect(inA((tx) => runAllotment(tx, A, U, prog, yearId))).rejects.toMatchObject({ code: 'invalid' });
  });
  it('enrols an accepted offer into a student record with an admission number and guardian', async () => {
    const prog = await inA((tx) => createProgram(tx, A, { code: 'CIV', name: 'Civil', durationYears: 4 }));
    await inA((tx) => setSeats(tx, A, { programId: prog, academicYearId: yearId, seats: 2 }));
    const a = await apply({ programId: prog, applicantName: 'Asha Rao', phone: '9876511111', fatherName: 'Ravi Rao', motherName: 'Latha Rao', parentPhone: '9876522222', gender: 'female' });
    await verify(a.id);
    await expect(inA((tx) => enrol(tx, A, U, a.id))).rejects.toMatchObject({ code: 'conflict' }); // not accepted yet
    await inA((tx) => runAllotment(tx, A, U, prog, yearId));
    await inA((tx) => setStatus(tx, A, U, a.id, 'accepted'));
    const { studentId, admissionNo } = await inA((tx) => enrol(tx, A, U, a.id));
    expect(admissionNo).toBe('26CIV0001');
    expect((await status(a.id)).status).toBe('enrolled');
    await expect(inA((tx) => enrol(tx, A, U, a.id))).rejects.toBeInstanceOf(AdmissionError); // only once

    const profile = await inA((tx) => getStudent(tx, pii, studentId));
    expect(profile).toMatchObject({ full_name: 'Asha Rao', student_phone: '9876511111', program_code: 'CIV', admission_no: '26CIV0001' });
    expect(profile?.guardians).toEqual([{ name: 'Ravi Rao', relation: 'father', phone: '9876522222' }, { name: 'Latha Rao', relation: 'mother', phone: null }]);
    expect(profile).toMatchObject({ father_name: 'Ravi Rao', mother_name: 'Latha Rao', parent_phone: '9876522222' });
    expect(profile?.timeline.map((e) => e.kind)).toEqual(['enrolled']);
    const listed = (await inA((tx) => listStudents(tx, pii, { q: '9876511111' }))).rows;
    expect(listed.map((s) => s.admission_no)).toEqual(['26CIV0001']);
    expect(listed[0]!.phone).toBe('******1111');
  });
});

describe('tenant isolation', () => {
  it('another college sees none of these records', async () => {
    const seen = await withTenant(runner, { collegeId: B, userId: U }, async (tx) => ({
      apps: (await tx.query('select id from adm.applications')).rows.length,
      students: (await tx.query('select id from sis.students')).rows.length,
      programs: (await tx.query('select id from acad.programs')).rows.length,
    }));
    expect(seen).toEqual({ apps: 0, students: 0, programs: 0 });
  });
  it('another college cannot attach an application to this college program', async () => {
    await expect(withTenant(runner, { collegeId: B, userId: U }, (tx) =>
      createApplication(tx, pii, B, U, { academicYearId: yearId, programId: progId, applicantName: 'X', phone: '9000000099' }))).rejects.toMatchObject({ code: 'invalid' });
  });
});
