import { Body, Controller, Delete, ForbiddenException, Get, Inject, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { PII, type PiiCrypto } from '../platform/pii';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { userPermissions } from './insights/service';
import {
  academicHistory, addPortfolioItem, addRemark, deletePortfolioItem, listPortfolio, attendanceSummary, campusInfo, feeHistory, listRemarks, performance, searchPeople,
} from './students/profile';
import { updateStudentDetails } from './students/details';
import { changeStudentStatus, completedCourse, graduateCompleted } from './students/lifecycle';
import { setRollNo } from './students/roll';

const uuid = z.string().uuid();
const ok = <T>(data: T) => ({ success: true, data, error: null });

/** The tabs of a student's profile, and the header people search. Each tab has its own permission. */
@Controller('v1')
@UseGuards(AuthGuard)
export class StudentProfileController {
  constructor(
    @Inject(AUTH_DEPS) private readonly deps: AuthDeps,
    @Inject(PII) private readonly pii: PiiCrypto,
  ) {}

  private async run<T>(req: AuthedRequest, fn: (tx: Tx, collegeId: string, userId: string) => Promise<T>): Promise<T> {
    const collegeId = req.collegeId!; const userId = req.user!.userId;
    try { return await withTenant(this.deps.runner, { collegeId, userId }, (tx) => fn(tx, collegeId, userId)); }
    catch (err) { return toHttpError(err); }
  }
  private id(value: string): string { try { return uuid.parse(value); } catch (err) { return toHttpError(err); } }

  @Get('students/:id/academics') @RequirePermission('students.read')
  async academics(@Req() req: AuthedRequest, @Param('id') id: string, @Query('yearId') yearId?: string) {
    return ok(await this.run(req, (tx) => academicHistory(tx, this.id(id), yearId ? this.id(yearId) : undefined)));
  }

  @Get('students/:id/fees') @RequirePermission('fees.read')
  async fees(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx) => feeHistory(tx, this.id(id)))); }

  @Get('students/:id/attendance') @RequirePermission('students.read')
  async attendance(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx) => attendanceSummary(tx, this.id(id)))); }

  /** Hostel or bus details for everyone with student access; the money owed only for people who may see fees. */
  @Get('students/:id/campus') @RequirePermission('students.read')
  async campus(@Req() req: AuthedRequest, @Param('id') id: string) {
    return ok(await this.run(req, async (tx, _c, u) => campusInfo(tx, this.id(id), (await userPermissions(tx, u)).has('fees.read'))));
  }

  @Get('students/:id/performance') @RequirePermission('students.read')
  async performance(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx) => performance(tx, this.id(id)))); }

  @Get('students/:id/remarks') @RequirePermission('students.read')
  async remarks(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx) => listRemarks(tx, this.id(id)))); }

  @Post('students/:id/remarks') @RequirePermission('students.remark')
  async remark(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    return ok({ id: await this.run(req, (tx, c, u) => addRemark(tx, c, u, this.id(id), body)) });
  }

  @Get('students/:id/portfolio') @RequirePermission('students.read')
  async portfolio(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx) => listPortfolio(tx, this.id(id)))); }

  @Post('students/:id/portfolio') @RequirePermission('students.remark')
  async addPortfolio(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    return ok({ id: await this.run(req, (tx, c, u) => addPortfolioItem(tx, c, u, this.id(id), body)) });
  }

  @Delete('students/:id/portfolio/:itemId') @RequirePermission('students.remark')
  async removePortfolio(@Req() req: AuthedRequest, @Param('id') id: string, @Param('itemId') itemId: string) {
    await this.run(req, (tx) => deletePortfolioItem(tx, this.id(id), this.id(itemId)));
    return ok({ deleted: true });
  }

  /** Corrects a student's own details (name, contact, date of birth, gender, parents). */
  @Put('students/:id/details') @RequirePermission('students.manage')
  async details(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    return ok(await this.run(req, (tx, c, u) => updateStudentDetails(tx, this.pii, c, u, this.id(id), body)));
  }

  /** A student graduates, withdraws, is suspended or comes back. Leaving frees their bed and bus seat and stops their login. */
  @Post('students/:id/status') @RequirePermission('students.manage')
  async status(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    return ok(await this.run(req, (tx, c, u) => changeStudentStatus(tx, c, u, this.id(id), body)));
  }
  /** Who has run through the full length of their course, ready to graduate. */
  @Get('lifecycle/completed') @RequirePermission('students.manage')
  async completed(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx) => completedCourse(tx))); }
  @Post('lifecycle/graduate') @RequirePermission('students.manage')
  async graduate(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx, c, u) => graduateCompleted(tx, c, u))); }

  /** Admin and office staff set the roll number once the college issues it (often weeks after joining). */
  @Put('students/:id/roll-no') @RequirePermission('students.roll_no')
  async rollNo(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    return ok(await this.run(req, (tx, c, u) => setRollNo(tx, c, u, this.id(id), body)));
  }

  /** What the signed-in person may do in this college, so screens can show or hide tabs and buttons. */
  @Get('access')
  async access(@Req() req: AuthedRequest) {
    if (!req.collegeId) throw new ForbiddenException('X-College header is required');
    return ok(await this.run(req, async (tx, _c, u) => ({
      permissions: [...(await userPermissions(tx, u))].sort(),
      scoped: (await tx.query<{ s: boolean }>('select platform.is_scoped_staff() as s')).rows[0]!.s,
    })));
  }

  /** People search for the header bar: students and staff, limited to what the caller may see. */
  @Get('search')
  async search(@Req() req: AuthedRequest, @Query('q') q = '') {
    if (!req.collegeId) throw new ForbiddenException('X-College header is required');
    return ok(await this.run(req, async (tx, _c, u) => {
      const perms = await userPermissions(tx, u);
      const can = { students: perms.has('students.read'), staff: perms.has('hr.read') };
      if (!can.students && !can.staff) throw new ForbiddenException('Your role cannot search people');
      return searchPeople(tx, this.pii, String(q).slice(0, 80), can);
    }));
  }
}
