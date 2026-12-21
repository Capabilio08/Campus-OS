import { Body, Controller, Delete, ForbiddenException, Get, Inject, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { describe } from './rules/engine';
import { createRuleSet, discardDraft, effectiveRules, listRuleSets, publish, recalculate, ruleSetDetail, saveDraft, trySample } from './rules/service';
import { userPermissions } from './insights/service';

const ok = <T>(data: T) => ({ success: true, data, error: null });
type Perms = ReadonlySet<string>;

/** Grading, marks and attendance rules: who sets them, which version is in force, and applying them to results. */
@Controller('v1/rules')
@UseGuards(AuthGuard)
export class RulesController {
  constructor(@Inject(AUTH_DEPS) private readonly deps: AuthDeps) {}

  private async run<T>(req: AuthedRequest, needs: string[] | null, fn: (tx: Tx, collegeId: string, userId: string, perms: Perms) => Promise<T>): Promise<T> {
    const collegeId = req.collegeId!; const userId = req.user!.userId;
    try {
      return await withTenant(this.deps.runner, { collegeId, userId }, async (tx) => {
        const perms = await userPermissions(tx, userId);
        if (needs && !needs.some((c) => perms.has(c))) throw new ForbiddenException('You are not allowed to do that');
        return fn(tx, collegeId, userId, perms);
      });
    } catch (err) { return toHttpError(err); }
  }

  @Get() async list(@Req() req: AuthedRequest) { return ok(await this.run(req, ['rules.manage', 'rules.publish'], (tx, _c, _u, p) => listRuleSets(tx, p))); }
  /** The rules in force for a program in plain words, for anyone who can see academics. */
  @Get('effective') async effective(@Req() req: AuthedRequest, @Query('programId') programId: string, @Query('batchYearId') batchYearId?: string) {
    return ok(await this.run(req, null, async (tx) => { const e = await effectiveRules(tx, programId, batchYearId); return { fromSet: e.fromSet, rules: e.rules, plain: describe(e.rules) }; }));
  }
  @Post() async create(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, ['rules.manage'], (tx, c, u, p) => createRuleSet(tx, c, u, p, b)) }); }
  @Post('recalculate') async recalc(@Req() req: AuthedRequest, @Body() b: unknown) { return ok(await this.run(req, ['rules.manage'], (tx, c, u, p) => recalculate(tx, c, u, p, b))); }
  @Get(':id') async one(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, ['rules.manage', 'rules.publish'], (tx, _c, _u, p) => ruleSetDetail(tx, id, p))); }
  @Put(':id/draft') async draft(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok({ version: await this.run(req, ['rules.manage'], (tx, c, u, p) => saveDraft(tx, c, u, p, id, b)) }); }
  @Delete(':id/draft') async drop(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, ['rules.manage'], (tx, _c, _u, p) => discardDraft(tx, p, id)); return ok({ removed: true }); }
  @Post(':id/publish') async pub(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok({ version: await this.run(req, ['rules.publish'], (tx, _c, u, p) => publish(tx, u, p, id, b)) }); }
  @Post(':id/try') async tryIt(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok(await this.run(req, ['rules.manage', 'rules.publish'], (tx, _c, _u, p) => trySample(tx, id, p, b))); }
}
