import { Controller, Get, Inject, NotFoundException, Param, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { PII, type PiiCrypto } from '../platform/pii';
import { withTenant, type Tx } from '../platform/tenant-tx';
import {
  facultyAttendance, facultyCollegePerformance, facultyDashboard, facultyDepartments, facultyPerformance, facultyTeaching, getFaculty, listFaculty,
} from './hr/faculty';
import { listStaff, staffInsights } from './hr/service';
import { userPermissions } from './insights/service';
import { contactVisibility } from './ops/prefs';

const ok = <T>(data: T) => ({ success: true, data, error: null });

/** Staff directory and faculty management (read-only for now). Adding and editing staff arrives with the full Staff records module. */
@Controller('v1/hr')
@UseGuards(AuthGuard)
export class HrController {
  constructor(
    @Inject(AUTH_DEPS) private readonly deps: AuthDeps,
    @Inject(PII) private readonly pii: PiiCrypto,
  ) {}

  private async run<T>(req: AuthedRequest, fn: (tx: Tx) => Promise<T>): Promise<T> {
    try { return await withTenant(this.deps.runner, { collegeId: req.collegeId!, userId: req.user!.userId }, fn); }
    catch (err) { return toHttpError(err); }
  }

  @Get('insights') @RequirePermission('hr.read')
  async insights(@Req() req: AuthedRequest) { return ok(await this.run(req, staffInsights)); }

  @Get('staff') @RequirePermission('hr.read')
  async staff(@Req() req: AuthedRequest, @Query() q: Record<string, string | undefined>) {
    let departmentId: string | undefined;
    try { departmentId = q.departmentId ? z.string().uuid().parse(q.departmentId) : undefined; } catch (err) { return toHttpError(err); }
    const kind = q.kind === 'teaching' || q.kind === 'non_teaching' ? q.kind : undefined;
    return ok(await this.run(req, (tx) => listStaff(tx, { q: q.q, kind, departmentId, status: q.status, page: q.page ? Number(q.page) : 1 })));
  }

  private uuid(value: string | undefined): string | undefined {
    if (!value) return undefined;
    try { return z.string().uuid().parse(value); } catch (err) { return toHttpError(err); }
  }

  /** Total, present and on-leave faculty for today. */
  @Get('faculty/dashboard') @RequirePermission('hr.read')
  async facultyDash(@Req() req: AuthedRequest) { return ok(await this.run(req, facultyDashboard)); }

  @Get('faculty/departments') @RequirePermission('hr.read')
  async facultyDepts(@Req() req: AuthedRequest) { return ok(await this.run(req, facultyDepartments)); }

  @Get('faculty') @RequirePermission('hr.read')
  async faculty(@Req() req: AuthedRequest, @Query() q: Record<string, string | undefined>) {
    const departmentId = this.uuid(q.departmentId);
    return ok(await this.run(req, (tx) => listFaculty(tx, { departmentId, q: q.q })));
  }

  @Get('faculty/:id') @RequirePermission('hr.read')
  async facultyOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    const f = await this.run(req, async (tx) => {
      const person = await getFaculty(tx, this.pii, this.uuid(id)!);
      if (!person) return null;
      // people may hide their phone and email from colleagues; the person themselves and anyone who manages staff still see them
      const me = req.user!.userId;
      if (person.user_id === me || (await userPermissions(tx, me)).has('hr.manage')) return person;
      const v = await contactVisibility(tx, person.user_id);
      return { ...person, phone: v.show_phone ? person.phone : null, email: v.show_email ? person.email : '' };
    });
    if (!f) throw new NotFoundException('Faculty member not found');
    return ok(f);
  }

  /** Subjects, workload, timetable and substitutions. */
  @Get('faculty/:id/teaching') @RequirePermission('hr.read')
  async teaching(@Req() req: AuthedRequest, @Param('id') id: string) {
    return ok(await this.run(req, async (tx) => facultyTeaching(tx, await this.userOf(tx, this.uuid(id)!))));
  }

  @Get('faculty/:id/attendance') @RequirePermission('hr.read')
  async facultyAtt(@Req() req: AuthedRequest, @Param('id') id: string) {
    return ok(await this.run(req, (tx) => facultyAttendance(tx, this.uuid(id)!)));
  }

  @Get('faculty/:id/performance') @RequirePermission('hr.read')
  async facultyPerf(@Req() req: AuthedRequest, @Param('id') id: string) {
    return ok(await this.run(req, (tx) => facultyPerformance(tx, this.uuid(id)!)));
  }

  @Get('faculty/:id/college-performance') @RequirePermission('hr.read')
  async collegePerf(@Req() req: AuthedRequest, @Param('id') id: string) {
    return ok(await this.run(req, async (tx) => facultyCollegePerformance(tx, await this.userOf(tx, this.uuid(id)!))));
  }

  private async userOf(tx: Tx, staffId: string): Promise<string> {
    const r = await tx.query<{ user_id: string }>(`select user_id from hr.staff where id = $1 and kind = 'teaching'`, [staffId]);
    if (!r.rows[0]) throw new NotFoundException('Faculty member not found');
    return r.rows[0].user_id;
  }
}
