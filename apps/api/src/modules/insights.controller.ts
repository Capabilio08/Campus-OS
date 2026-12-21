import { Controller, Get, Inject, Req, UseGuards } from '@nestjs/common';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { withTenant, type Tx } from '../platform/tenant-tx';
import {
  admissionsInsights, approvalsInsights, documentsInsights, notificationsInsights, overview, peopleInsights, studentsInsights,
} from './insights/service';

const ok = <T>(data: T) => ({ success: true, data, error: null });

/** Read-only dashboards. Each needs the same permission as the module it summarises. */
@Controller('v1/insights')
@UseGuards(AuthGuard)
export class InsightsController {
  constructor(@Inject(AUTH_DEPS) private readonly deps: AuthDeps) {}

  private run<T>(req: AuthedRequest, fn: (tx: Tx) => Promise<T>) {
    return withTenant(this.deps.runner, { collegeId: req.collegeId!, userId: req.user!.userId }, fn);
  }

  @Get('overview') @RequirePermission('platform.members_read')
  async overview(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx) => overview(tx, req.user!.userId))); }

  @Get('admissions') @RequirePermission('admissions.read')
  async admissions(@Req() req: AuthedRequest) { return ok(await this.run(req, admissionsInsights)); }

  @Get('students') @RequirePermission('students.read')
  async students(@Req() req: AuthedRequest) { return ok(await this.run(req, studentsInsights)); }

  @Get('people') @RequirePermission('platform.members_read')
  async people(@Req() req: AuthedRequest) { return ok(await this.run(req, peopleInsights)); }

  @Get('documents') @RequirePermission('documents.read')
  async documents(@Req() req: AuthedRequest) { return ok(await this.run(req, documentsInsights)); }

  @Get('notifications') @RequirePermission('notifications.send')
  async notifications(@Req() req: AuthedRequest) { return ok(await this.run(req, notificationsInsights)); }

  @Get('approvals') @RequirePermission('workflow.manage')
  async approvals(@Req() req: AuthedRequest) { return ok(await this.run(req, approvalsInsights)); }
}
