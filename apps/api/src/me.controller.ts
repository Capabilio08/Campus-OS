import { Controller, Get, Inject, Req, UseGuards } from '@nestjs/common';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from './platform/auth.guard';
import { listUserColleges } from './platform/rbac';
import { withTenant } from './platform/tenant-tx';

@Controller('v1')
@UseGuards(AuthGuard)
export class MeController {
  constructor(@Inject(AUTH_DEPS) private readonly deps: AuthDeps) {}

  @Get('me')
  async me(@Req() req: AuthedRequest) {
    const colleges = await listUserColleges(this.deps.runner, req.user!.userId);
    return { success: true, data: { userId: req.user!.userId, email: req.user!.email, colleges }, error: null };
  }

  // First tenant-scoped, permission-guarded route: proves guard + RLS end to end.
  @Get('roles')
  @RequirePermission('platform.roles_read')
  async roles(@Req() req: AuthedRequest) {
    const rows = await withTenant(this.deps.runner, { collegeId: req.collegeId!, userId: req.user!.userId }, async (tx) =>
      (await tx.query<{ id: string; code: string; name: string }>('select id, code, name from platform.roles order by code')).rows);
    return { success: true, data: rows, error: null };
  }
}
