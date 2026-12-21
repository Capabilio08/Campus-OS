import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { userPermissions } from './insights/service';
import { calendar, createFiling, filingDetail, listFilings, moveFiling, saveEntries } from './reports/service';
import { TEMPLATES } from './reports/templates';

const ok = <T>(data: T) => ({ success: true, data, error: null });
const entriesBody = z.object({ values: z.record(z.string().max(60), z.unknown()) });

/** Annual reports and returns to the university and to regulators, for the college named by X-College. */
@Controller('v1/reports')
@UseGuards(AuthGuard)
export class ReportsController {
  constructor(@Inject(AUTH_DEPS) private readonly deps: AuthDeps) {}

  private async run<T>(req: AuthedRequest, fn: (tx: Tx, collegeId: string, userId: string) => Promise<T>): Promise<T> {
    const collegeId = req.collegeId!; const userId = req.user!.userId;
    try { return await withTenant(this.deps.runner, { collegeId, userId }, (tx) => fn(tx, collegeId, userId)); }
    catch (err) { return toHttpError(err); }
  }

  @Get('templates') @RequirePermission('reports.read')
  templates() { return ok(TEMPLATES.map(({ sections, ...t }) => ({ ...t, fields: sections.reduce((n, s) => n + s.fields.length, 0) }))); }
  @Get('calendar') @RequirePermission('reports.read')
  async calendar(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx) => calendar(tx))); }
  @Get('filings') @RequirePermission('reports.read')
  async filings(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx) => listFilings(tx))); }
  @Post('filings') @RequirePermission('reports.manage')
  async create(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c, u) => createFiling(tx, c, u, b)) }); }
  @Get('filings/:id') @RequirePermission('reports.read')
  async detail(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx, c) => filingDetail(tx, c, id))); }
  @Post('filings/:id/entries') @RequirePermission('reports.manage')
  async entries(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) {
    await this.run(req, (tx, c, u) => saveEntries(tx, c, u, id, entriesBody.parse(b).values)); return ok({ saved: true });
  }
  @Post('filings/:id/move') @RequirePermission('reports.read')
  async move(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) {
    await this.run(req, async (tx, c, u) => moveFiling(tx, c, u, await userPermissions(tx, u), id, b)); return ok({ moved: true });
  }
}
