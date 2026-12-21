import { Body, Controller, Delete, ForbiddenException, Get, Inject, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { userPermissions } from './insights/service';
import { deleteBudget, getSettings, listBudgets, saveBudget, saveSettings } from './expenses/budgets';
import { createAccount, createType, createVoucher, deleteAccount, deleteVoucher, ensureBooks, listAccounts, listTypes, listVouchers, syncBooks, updateAccount } from './expenses/accounts';
import { createRun, listRuns, listStructures, mySlips, moveRun, runDetail, saveStructure, slipDetail, updateSlips } from './expenses/payroll';
import { createVendor, listVendors, setVendorActive, updateVendor, vendorOptions } from './expenses/vendors';
import { periodFor } from './reports/templates';

const ok = <T>(data: T) => ({ success: true, data, error: null });
type Perms = ReadonlySet<string>;
const ANY_EXPENSE = ['expenses.request', 'expenses.read', 'expenses.approve', 'expenses.pay', 'expenses.final'];
const FINANCE = ['expenses.read', 'expenses.approve', 'expenses.pay', 'expenses.final'];
const BOOKS_READ = ['expenses.read', 'expenses.pay', 'expenses.final'];
const BOOKS_WRITE = ['expenses.pay', 'expenses.final'];

/** Vendors, budgets, approval rules and payroll: the finance controls inside Expenses. */
@Controller('v1/finance')
@UseGuards(AuthGuard)
export class FinanceController {
  constructor(@Inject(AUTH_DEPS) private readonly deps: AuthDeps) {}

  /** Runs with the person's permissions loaded; `any` lists the permissions of which at least one is required (omit for open to any signed-in member). */
  private async run<T>(req: AuthedRequest, any: string[] | null, fn: (tx: Tx, collegeId: string, userId: string, perms: Perms) => Promise<T>): Promise<T> {
    const collegeId = req.collegeId!; const userId = req.user!.userId;
    try {
      return await withTenant(this.deps.runner, { collegeId, userId }, async (tx) => {
        const perms = await userPermissions(tx, userId);
        if (any && !any.some((c) => perms.has(c))) throw new ForbiddenException('You are not allowed to do that');
        return fn(tx, collegeId, userId, perms);
      });
    } catch (err) { return toHttpError(err); }
  }

  // ---- vendors
  @Get('vendors') async vendors(@Req() req: AuthedRequest, @Query('q') q?: string, @Query('active') active?: string) { return ok(await this.run(req, FINANCE, (tx) => listVendors(tx, { q, active }))); }
  @Get('vendors/options') async vendorOpts(@Req() req: AuthedRequest) { return ok(await this.run(req, ANY_EXPENSE, (tx) => vendorOptions(tx))); }
  @Post('vendors') async addVendor(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, FINANCE, (tx, c) => createVendor(tx, c, b)) }); }
  @Put('vendors/:id') async editVendor(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, FINANCE, (tx) => updateVendor(tx, id, b)); return ok({ saved: true }); }
  @Post('vendors/:id/active') async vendorActive(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: { active?: boolean }) { await this.run(req, FINANCE, (tx) => setVendorActive(tx, id, b?.active === true)); return ok({ saved: true }); }

  // ---- budgets and approval rules
  @Get('budgets') async budgets(@Req() req: AuthedRequest, @Query('period') period?: string) { const p = period || periodFor(new Date()); return ok({ period: p, rows: await this.run(req, FINANCE, (tx) => listBudgets(tx, p)) }); }
  @Post('budgets') async setBudget(@Req() req: AuthedRequest, @Body() b: unknown) { await this.run(req, ['expenses.final'], (tx, c, u) => saveBudget(tx, c, u, b)); return ok({ saved: true }); }
  @Delete('budgets/:id') async removeBudget(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, ['expenses.final'], (tx) => deleteBudget(tx, id)); return ok({ removed: true }); }
  @Get('rules') async rules(@Req() req: AuthedRequest) { return ok(await this.run(req, FINANCE, (tx) => getSettings(tx))); }
  @Post('rules') async setRules(@Req() req: AuthedRequest, @Body() b: unknown) { await this.run(req, ['expenses.final'], (tx, c, u) => saveSettings(tx, c, u, b)); return ok({ saved: true }); }

  // ---- books: ledgers, vouchers, posting
  @Get('books') async books(@Req() req: AuthedRequest, @Query('month') month?: string, @Query('page') page?: string) {
    return ok(await this.run(req, BOOKS_READ, async (tx, c, _u, p) => {
      const canWrite = BOOKS_WRITE.some((x) => p.has(x));
      if (canWrite) await ensureBooks(tx, c);
      return { canWrite, accounts: await listAccounts(tx), types: await listTypes(tx), vouchers: await listVouchers(tx, { month, page: page ? Number(page) : undefined }) };
    }));
  }
  @Post('books/sync') async sync(@Req() req: AuthedRequest) { return ok({ posted: await this.run(req, BOOKS_WRITE, (tx, c, u) => syncBooks(tx, c, u)) }); }
  @Post('books/accounts') async addAccount(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, BOOKS_WRITE, (tx, c) => createAccount(tx, c, b)) }); }
  @Put('books/accounts/:id') async editAccount(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, BOOKS_WRITE, (tx) => updateAccount(tx, id, b)); return ok({ saved: true }); }
  @Delete('books/accounts/:id') async removeAccount(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, BOOKS_WRITE, (tx) => deleteAccount(tx, id)); return ok({ removed: true }); }
  @Post('books/types') async addType(@Req() req: AuthedRequest, @Body() b: unknown) { await this.run(req, BOOKS_WRITE, (tx, c) => createType(tx, c, b)); return ok({ saved: true }); }
  @Post('books/vouchers') async addVoucher(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ no: await this.run(req, BOOKS_WRITE, (tx, c, u) => createVoucher(tx, c, u, b)) }); }
  @Delete('books/vouchers/:id') async removeVoucher(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, BOOKS_WRITE, (tx) => deleteVoucher(tx, id)); return ok({ removed: true }); }

  // ---- payroll
  @Get('payroll/structures') async structures(@Req() req: AuthedRequest, @Query('q') q?: string, @Query('page') page?: string) { return ok(await this.run(req, ['payroll.manage'], (tx) => listStructures(tx, { q, page: page ? Number(page) : undefined }))); }
  @Put('payroll/structures/:staffId') async setStructure(@Req() req: AuthedRequest, @Param('staffId') id: string, @Body() b: unknown) { await this.run(req, ['payroll.manage'], (tx, c, u) => saveStructure(tx, c, u, id, b)); return ok({ saved: true }); }
  @Get('payroll/runs') async runs(@Req() req: AuthedRequest) { return ok(await this.run(req, ['payroll.manage', 'expenses.final', 'expenses.pay'], (tx, _c, _u, p) => listRuns(tx, p))); }
  @Post('payroll/runs') async newRun(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, ['payroll.manage'], (tx, c, u) => createRun(tx, c, u, b)) }); }
  @Get('payroll/mine') async mine(@Req() req: AuthedRequest) { return ok(await this.run(req, null, (tx, _c, u) => mySlips(tx, u))); }
  @Get('payroll/runs/:id') async run1(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, ['payroll.manage', 'expenses.final', 'expenses.pay'], (tx, _c, _u, p) => runDetail(tx, id, p))); }
  @Put('payroll/runs/:id/slips') async slips(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, ['payroll.manage'], (tx, c, u) => updateSlips(tx, c, u, id, b)); return ok({ saved: true }); }
  @Post('payroll/runs/:id/move') async moveR(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, ['payroll.manage', 'expenses.final', 'expenses.pay'], (tx, c, u, p) => moveRun(tx, c, u, p, id, b)); return ok({ moved: true }); }
  @Get('payroll/runs/:id/slip/:staffId') async slip(@Req() req: AuthedRequest, @Param('id') id: string, @Param('staffId') staffId: string) { return ok(await this.run(req, null, (tx, _c, u, p) => slipDetail(tx, id, staffId, u, p))); }
}
