import { Body, Controller, Get, Inject, NotFoundException, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { PII, type PiiCrypto } from '../platform/pii';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { editProgram, editYear } from './academics/edit';
import { createProgram, createYear, listPrograms, listSeats, listYears, setSeats } from './academics/service';
import {
  applicationHistory, createApplication, enrol, listApplications, runAllotment, setStatus, type AppStatus,
} from './admissions/service';
import { getStudent, listStudents } from './students/service';

const uuid = z.string().uuid();
const statusBody = z.object({
  to: z.enum(['verified', 'rejected', 'declined', 'accepted', 'withdrawn']),
  note: z.string().max(500).optional(),
});
const allotBody = z.object({ programId: uuid, academicYearId: uuid });
const ok = <T>(data: T) => ({ success: true, data, error: null });

/** Programs and years, admissions, and student records for the college named by X-College. */
@Controller('v1')
@UseGuards(AuthGuard)
export class CollegeController {
  constructor(
    @Inject(AUTH_DEPS) private readonly deps: AuthDeps,
    @Inject(PII) private readonly pii: PiiCrypto,
  ) {}

  private async run<T>(req: AuthedRequest, fn: (tx: Tx, collegeId: string, userId: string) => Promise<T>): Promise<T> {
    const collegeId = req.collegeId!; const userId = req.user!.userId;
    try {
      return await withTenant(this.deps.runner, { collegeId, userId }, (tx) => fn(tx, collegeId, userId));
    } catch (err) { return toHttpError(err); }
  }

  // ---- academics setup ----
  @Get('academics/years') @RequirePermission('admissions.read')
  async years(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx) => listYears(tx))); }

  @Post('academics/years') @RequirePermission('acad.manage')
  async addYear(@Req() req: AuthedRequest, @Body() body: unknown) {
    return ok({ id: await this.run(req, (tx, c) => createYear(tx, c, body)) });
  }

  @Put('academics/years/:id') @RequirePermission('acad.manage')
  async changeYear(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) { await this.run(req, (tx) => editYear(tx, uuid.parse(id), body)); return ok({ saved: true }); }
  @Put('academics/programs/:id') @RequirePermission('acad.manage')
  async changeProgram(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) { await this.run(req, (tx) => editProgram(tx, uuid.parse(id), body)); return ok({ saved: true }); }

  @Get('academics/programs') @RequirePermission('admissions.read')
  async programs(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx) => listPrograms(tx))); }

  @Post('academics/programs') @RequirePermission('acad.manage')
  async addProgram(@Req() req: AuthedRequest, @Body() body: unknown) {
    return ok({ id: await this.run(req, (tx, c) => createProgram(tx, c, body)) });
  }

  @Get('academics/seats') @RequirePermission('admissions.read')
  async seats(@Req() req: AuthedRequest, @Query('programId') p: string, @Query('academicYearId') y: string) {
    return ok(await this.run(req, (tx) => listSeats(tx, uuid.parse(p), uuid.parse(y))));
  }

  @Put('academics/seats') @RequirePermission('acad.manage')
  async putSeats(@Req() req: AuthedRequest, @Body() body: unknown) {
    await this.run(req, (tx, c) => setSeats(tx, c, body));
    return ok({ saved: true });
  }

  // ---- admissions ----
  @Get('admissions/applications') @RequirePermission('admissions.read')
  async applications(@Req() req: AuthedRequest, @Query() q: Record<string, string | undefined>) {
    return ok(await this.run(req, (tx) => listApplications(tx, this.pii, {
      status: q.status, programId: q.programId, academicYearId: q.academicYearId, q: q.q })));
  }

  @Post('admissions/applications') @RequirePermission('admissions.manage')
  async addApplication(@Req() req: AuthedRequest, @Body() body: unknown) {
    return ok(await this.run(req, (tx, c, u) => createApplication(tx, this.pii, c, u, body)));
  }

  @Get('admissions/applications/:id') @RequirePermission('admissions.read')
  async application(@Req() req: AuthedRequest, @Param('id') id: string) {
    const appId = uuid.parse(id);
    const found = await this.run(req, async (tx) => ({
      application: (await listApplications(tx, this.pii, { id: appId }))[0],
      history: await applicationHistory(tx, appId),
    }));
    if (!found.application) throw new NotFoundException('Application not found');
    return ok(found);
  }

  @Post('admissions/applications/:id/status') @RequirePermission('admissions.manage')
  async status(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    const b = statusBody.parse(body);
    await this.run(req, (tx, c, u) => setStatus(tx, c, u, uuid.parse(id), b.to as AppStatus, b.note));
    return ok({ status: b.to });
  }

  @Post('admissions/allot') @RequirePermission('admissions.manage')
  async allot(@Req() req: AuthedRequest, @Body() body: unknown) {
    const b = allotBody.parse(body);
    return ok(await this.run(req, (tx, c, u) => runAllotment(tx, c, u, b.programId, b.academicYearId)));
  }

  @Post('admissions/applications/:id/enrol') @RequirePermission('admissions.manage')
  async enrol(@Req() req: AuthedRequest, @Param('id') id: string) {
    return ok(await this.run(req, (tx, c, u) => enrol(tx, c, u, uuid.parse(id))));
  }

  // ---- students ----
  @Get('students') @RequirePermission('students.read')
  async students(@Req() req: AuthedRequest, @Query() q: Record<string, string | undefined>) {
    return ok(await this.run(req, (tx) => listStudents(tx, this.pii, { q: q.q, programId: q.programId, status: q.status, page: q.page ? Number(q.page) : 1 })));
  }

  @Get('students/:id') @RequirePermission('students.read')
  async student(@Req() req: AuthedRequest, @Param('id') id: string) {
    const s = await this.run(req, (tx) => getStudent(tx, this.pii, uuid.parse(id)));
    if (!s) throw new NotFoundException('Student not found');
    return ok(s);
  }
}
