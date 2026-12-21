import { BadRequestException, ConflictException, Controller, Get, Inject, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { PII, type PiiCrypto } from '../platform/pii';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { academicHistory, attendanceSummary, feeHistory, performance } from './students/profile';
import { grantStudentLogin, ownPayments, ownStudent } from './students/portal';
import { getStudent } from './students/service';

const ok = <T>(data: T) => ({ success: true, data, error: null });
const uuid = z.string().uuid();

/** What a signed-in student sees: their own record only. Row-level security backs every route here. */
@Controller('v1')
@UseGuards(AuthGuard)
export class PortalController {
  constructor(
    @Inject(AUTH_DEPS) private readonly deps: AuthDeps,
    @Inject(PII) private readonly pii: PiiCrypto,
  ) {}

  private async run<T>(req: AuthedRequest, fn: (tx: Tx) => Promise<T>): Promise<T> {
    try { return await withTenant(this.deps.runner, { collegeId: req.collegeId!, userId: req.user!.userId }, fn); }
    catch (err) { return toHttpError(err); }
  }

  private mine<T>(req: AuthedRequest, fn: (tx: Tx, studentId: string) => Promise<T>): Promise<T> {
    return this.run(req, async (tx) => {
      const id = await ownStudent(tx);
      if (!id) throw new NotFoundException('No student record is linked to this login');
      return fn(tx, id);
    });
  }

  @Get('portal/profile') @RequirePermission('portal.student')
  async profile(@Req() req: AuthedRequest) {
    const p = await this.mine(req, (tx, id) => getStudent(tx, this.pii, id));
    // staff remarks and internal notes are not the student's to read: keep milestones, and drop who recorded them
    return ok(p && { ...p, timeline: p.timeline.filter((t) => ['enrolled', 'roll_no', 'stay', 'travel'].includes(t.kind)).map((t) => ({ ...t, actor: null })) });
  }

  @Get('portal/academics') @RequirePermission('portal.student')
  async academics(@Req() req: AuthedRequest) { return ok(await this.mine(req, (tx, id) => academicHistory(tx, id))); }

  @Get('portal/attendance') @RequirePermission('portal.student')
  async attendance(@Req() req: AuthedRequest) { return ok(await this.mine(req, (tx, id) => attendanceSummary(tx, id))); }

  @Get('portal/performance') @RequirePermission('portal.student')
  async performance(@Req() req: AuthedRequest) { return ok(await this.mine(req, (tx, id) => performance(tx, id))); }

  @Get('portal/fees') @RequirePermission('portal.student')
  async fees(@Req() req: AuthedRequest) {
    return ok(await this.mine(req, async (tx, id) => ({ fees: await feeHistory(tx, id), payments: await ownPayments(tx) })));
  }

  /** Administrators: give a student a login from the email taken at admission. */
  @Post('students/:id/login') @RequirePermission('platform.members_write')
  async grant(@Req() req: AuthedRequest, @Param('id') id: string) {
    let studentId: string;
    try { studentId = uuid.parse(id); } catch (err) { return toHttpError(err); }
    try { return ok({ userId: await this.run(req, (tx) => grantStudentLogin(tx, studentId)) }); }
    catch (err) {
      // the SQL function states its refusals in plain words; pass those on as 400/409 instead of a 500
      if (err instanceof Error && /^Add an email/.test(err.message)) throw new BadRequestException(err.message);
      if (err instanceof Error && /^That email already/.test(err.message)) throw new ConflictException(err.message);
      throw err;
    }
  }
}
