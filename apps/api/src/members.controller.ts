import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ZodError } from 'zod';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from './platform/auth.guard';
import { toHttpError } from './http-errors';
import { addPerson, inviteExisting, leaveCollege, lookupPeople, personDetail, returnToCollege, setAccess, setRoles, updatePerson } from './platform/people';
import { MemberError, inviteMember, listMembers, searchMembers, type IdentityAdmin } from './platform/members';
import { withTenant, type Tx } from './platform/tenant-tx';

export const IDENTITY = 'IDENTITY';
export interface IdentityDeps { admin: IdentityAdmin; redirectTo: string }

@Controller('v1/members')
@UseGuards(AuthGuard)
export class MembersController {
  constructor(
    @Inject(AUTH_DEPS) private readonly deps: AuthDeps,
    @Inject(IDENTITY) private readonly identity: IdentityDeps,
  ) {}

  private ctx(req: AuthedRequest) { return { collegeId: req.collegeId!, actorId: req.user!.userId, redirectTo: this.identity.redirectTo }; }
  private tenant<T>(req: AuthedRequest, fn: (tx: Tx) => Promise<T>): Promise<T> { return this.guard(() => withTenant(this.deps.runner, { collegeId: req.collegeId!, userId: req.user!.userId }, fn)); }
  private async guard<T>(fn: () => Promise<T>): Promise<T> { try { return await fn(); } catch (err) { return toHttpError(err); } }

  @Get()
  @RequirePermission('platform.members_read')
  async list(@Req() req: AuthedRequest) {
    const rows = await withTenant(this.deps.runner, { collegeId: req.collegeId!, userId: req.user!.userId }, listMembers);
    return { success: true, data: rows, error: null };
  }

  @Get('search')
  @RequirePermission('platform.members_read')
  async search(@Req() req: AuthedRequest, @Query() q: { role?: string; q?: string; page?: string }) {
    const rows = await withTenant(this.deps.runner, { collegeId: req.collegeId!, userId: req.user!.userId }, (tx) => searchMembers(tx, { role: q.role, q: q.q, page: q.page ? Number(q.page) : undefined }));
    return { success: true, data: rows, error: null };
  }

  @Get('lookup')
  @RequirePermission('platform.members_read')
  async lookup(@Req() req: AuthedRequest, @Query('q') q?: string) {
    return { success: true, data: await this.tenant(req, (tx) => lookupPeople(tx, q ?? '')), error: null };
  }

  @Post('people')
  @HttpCode(201)
  @RequirePermission('platform.members_write')
  async addPerson(@Req() req: AuthedRequest, @Body() body: unknown) {
    return { success: true, data: await this.guard(() => addPerson(this.deps.runner, this.identity.admin, this.ctx(req), body)), error: null };
  }

  @Get('people/:id')
  @RequirePermission('platform.members_read')
  async person(@Req() req: AuthedRequest, @Param('id') id: string) {
    return { success: true, data: await this.tenant(req, (tx) => personDetail(tx, id)), error: null };
  }

  @Put('people/:id')
  @RequirePermission('platform.members_write')
  async editPerson(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) { await this.tenant(req, (tx) => updatePerson(tx, id, body)); return { success: true, data: { saved: true }, error: null }; }

  @Post('people/:id/roles')
  @RequirePermission('platform.members_write')
  async roles(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) { await this.tenant(req, (tx) => setRoles(tx, id, body)); return { success: true, data: { saved: true }, error: null }; }

  @Post('people/:id/access')
  @RequirePermission('platform.members_write')
  async access(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) { await this.tenant(req, (tx) => setAccess(tx, id, body)); return { success: true, data: { saved: true }, error: null }; }

  @Post('people/:id/leave')
  @RequirePermission('platform.members_write')
  async leave(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) { await this.tenant(req, (tx) => leaveCollege(tx, id, body)); return { success: true, data: { saved: true }, error: null }; }

  @Post('people/:id/return')
  @RequirePermission('platform.members_write')
  async rejoin(@Req() req: AuthedRequest, @Param('id') id: string) { await this.tenant(req, (tx) => returnToCollege(tx, id)); return { success: true, data: { saved: true }, error: null }; }

  @Post('people/:id/login')
  @RequirePermission('platform.members_write')
  async login(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    return { success: true, data: await this.guard(() => inviteExisting(this.deps.runner, this.identity.admin, this.ctx(req), id, body)), error: null };
  }

  @Post('invite')
  @HttpCode(201)
  @RequirePermission('platform.members_write')
  async invite(@Req() req: AuthedRequest, @Body() body: unknown) {
    try {
      const id = await inviteMember(this.deps.runner, this.identity.admin,
        { collegeId: req.collegeId!, actorId: req.user!.userId, redirectTo: this.identity.redirectTo }, body);
      return { success: true, data: { membershipId: id }, error: null };
    } catch (err) {
      if (err instanceof ZodError) throw new BadRequestException(err.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
      if (err instanceof MemberError && err.code === 'exists') throw new ConflictException(err.message);
      if (err instanceof MemberError && err.code === 'unknown_role') throw new BadRequestException(err.message);
      throw err;
    }
  }
}
