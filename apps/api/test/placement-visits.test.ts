import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { addApplicant, addDrive, driveDetail, editDrive, listDrives, placementsDashboard, setDriveStatus } from '../src/modules/ops/placements';
import { withTenant, type Tx, type TxRunner } from '../src/platform/tenant-tx';

const migrations = join(__dirname, '..', '..', '..', 'packages', 'db', 'migrations');
const T = '00000000-0000-0000-0000-0000000000f1';
const A = '00000000-0000-0000-0000-0000000000a1';
const U = '00000000-0000-0000-0000-0000000000c1';
let db: PGlite; let cse = ''; let mech = '';
const runner: TxRunner = {
  async run<R>(fn: (tx: Tx) => Promise<R>): Promise<R> {
    await db.exec('begin; set local role erp_app;');
    try { const out = await fn({ query: async (sql, p) => ({ rows: (await db.query(sql, p)).rows as never }) }); await db.exec('commit'); return out; }
    catch (e) { await db.exec('rollback'); throw e; }
  },
};
const inA = <R>(fn: (tx: Tx) => Promise<R>) => withTenant(runner, { collegeId: A, userId: U }, fn);
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0]!;
const visit = { company: 'Infosys', role: 'Systems Engineer, Analyst', ctcLpa: 5 };

beforeAll(async () => {
  db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(migrations, f), 'utf8'));
  await db.exec(`
    insert into platform.tenants(id,name) values ('${T}','T');
    insert into platform.colleges(id,tenant_id,code,name) values ('${A}','${T}','col-a','A');
    insert into platform.users(id,email,full_name) values ('${U}','u@x.in','Registrar');
    insert into acad.academic_years(college_id,label,starts_on,ends_on) values ('${A}','2023-24','2023-06-01','2024-05-31');
    insert into acad.programs(college_id,code,name,duration_years,stream) values ('${A}','BCSE','B.Tech CSE',4,'CSE'),('${A}','BMEC','B.Tech Mechanical',4,'Mechanical');`);
  cse = (await one<{ id: string }>(`select id from acad.programs where code='BCSE'`)).id; mech = (await one<{ id: string }>(`select id from acad.programs where code='BMEC'`)).id;
  const y = (await one<{ id: string }>(`select id from acad.academic_years`)).id;
  for (const [no, prog] of [['C001', cse], ['C002', cse], ['M001', mech]] as const) await db.exec(`insert into sis.students(college_id,admission_no,full_name,program_id,academic_year_id) values ('${A}','${no}','Student ${no}','${prog}','${y}')`);
  await db.exec(`insert into exam.semester_results(college_id,student_id,semester,academic_year_id,sgpa,credits_registered,credits_earned,result) select '${A}', id, 1, '${y}', 5.5, 20, 20, 'pass' from sis.students where admission_no = 'C002'`);
});

describe('recording a company visit', () => {
  it('keeps everything the TPO team enters, and fixes the website address', async () => {
    const id = await inA((tx) => addDrive(tx, A, { ...visit, website: 'infosys.com', visitType: 'job', driveOn: '2027-01-12', registrationCloses: '2027-01-05', packageText: '₹4.5–8 LPA',
      venue: 'Seminar Hall A', eligibleBranches: 'cse, ece , CSE', skills: 'Java, SQL', eligibility: '60%+ throughout, no active backlogs.', minCgpa: 6.5, city: 'Bengaluru' }));
    const d = await inA((tx) => driveDetail(tx, id));
    expect(d).toMatchObject({ company: 'Infosys', website: 'https://infosys.com', registration_closes: '2027-01-05', visit_type: 'job', package_text: '₹4.5–8 LPA', venue: 'Seminar Hall A',
      eligible_branches: ['CSE', 'ECE'], skills: ['Java', 'SQL'], eligibility: '60%+ throughout, no active backlogs.', status: 'registration_open' });
  });
  it('needs only a company and role: a visit can be planned with no date, no package and no website', async () => {
    const id = await inA((tx) => addDrive(tx, A, { company: 'Tidal Logistics', role: 'Trainee', status: 'planned' }));
    expect(await inA((tx) => driveDetail(tx, id))).toMatchObject({ status: 'planned', drive_on: null, ctc_lpa: null, website: null, eligible_branches: [] });
  });
  it('refuses a bad website, type, status or date', async () => {
    await expect(inA((tx) => addDrive(tx, A, { ...visit, website: 'not a website' }))).rejects.toThrow();
    await expect(inA((tx) => addDrive(tx, A, { ...visit, visitType: 'holiday' }))).rejects.toThrow();
    await expect(inA((tx) => addDrive(tx, A, { ...visit, status: 'upcoming' }))).rejects.toThrow();
    await expect(inA((tx) => addDrive(tx, A, { ...visit, driveOn: '2027-02-30' }))).rejects.toThrow();
  });
  it('a company keeps one website across its visits', async () => {
    await inA((tx) => addDrive(tx, A, { company: 'Infosys', role: 'Intern', visitType: 'internship' }));
    const rows = await inA((tx) => listDrives(tx));
    expect(rows.filter((r) => r.company === 'Infosys').every((r) => r.website === 'https://infosys.com')).toBe(true);
  });
});

describe('changing a visit afterwards', () => {
  it('edits any field, including the company’s website, and the status', async () => {
    const id = (await inA((tx) => listDrives(tx))).find((r) => r.role === 'Intern')!.id;
    await inA((tx) => editDrive(tx, id, { role: 'Summer intern', website: 'https://www.infosys.com', registrationCloses: '2027-03-01', venue: 'Online', skills: 'Python' }));
    expect(await inA((tx) => driveDetail(tx, id))).toMatchObject({ role: 'Summer intern', website: 'https://www.infosys.com', registration_closes: '2027-03-01', venue: 'Online', skills: ['Python'] });
    await inA((tx) => setDriveStatus(tx, id, { status: 'cancelled' }));
    expect((await inA((tx) => driveDetail(tx, id))).status).toBe('cancelled');
    await expect(inA((tx) => editDrive(tx, '00000000-0000-4000-8000-000000000999', { role: 'Ghost' }))).rejects.toThrow(/not found/i);
  });
});

describe('students registering', () => {
  let open = '';
  beforeAll(async () => { open = await inA((tx) => addDrive(tx, A, { company: 'CSE Only Co', role: 'Dev', eligibleBranches: 'CSE', minCgpa: 6 })); });
  it('only students of the branches the company is open to can register', async () => {
    await expect(inA((tx) => addApplicant(tx, A, open, { admissionNo: 'M001' }))).rejects.toThrow(/branch|open to/i);
    await inA((tx) => addApplicant(tx, A, open, { admissionNo: 'C001' }));
  });
  it('still checks the CGPA, and refuses a visit that is cancelled or completed', async () => {
    await expect(inA((tx) => addApplicant(tx, A, open, { admissionNo: 'C002' }))).rejects.toThrow(/CGPA/);
    await inA((tx) => setDriveStatus(tx, open, { status: 'completed' }));
    await expect(inA((tx) => addApplicant(tx, A, open, { admissionNo: 'C001' }))).rejects.toThrow(/completed|closed/i);
  });
});

describe('the overview', () => {
  it('counts visits still to happen, not completed or cancelled ones', async () => {
    const d = await inA((tx) => placementsDashboard(tx));
    const all = await inA((tx) => listDrives(tx));
    expect(d.upcoming).toBe(all.filter((r) => !['completed', 'cancelled'].includes(r.status)).length);
    expect(d.avgCtc).toBeNull(); // nobody has an offer yet, and visits without a numeric package do not break the figures
  });
  it('lists by status', async () => {
    expect((await inA((tx) => listDrives(tx, 'planned'))).map((r) => r.company)).toEqual(['Tidal Logistics']);
  });
});
