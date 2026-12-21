import { BadRequestException, Body, Controller, ForbiddenException, Get, Inject, Param, Post, Query, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { FILE_STORE, type FileStore } from './documents/file-store';
import { MAX_BYTES, downloadDocument } from './documents/service';
import { attachFile, createExpense, expenseDetail, exportExpenses, fileVisible, listExpenses, moveExpense, summary, updateExpense, type Filters } from './expenses/service';
import { userPermissions } from './insights/service';

const ok = <T>(data: T) => ({ success: true, data, error: null });
const FILE_TYPES = z.enum(['quotation', 'bill', 'payment_proof']);
const ANY = ['expenses.request', 'expenses.read', 'expenses.approve', 'expenses.pay'];
type Q = Record<string, string | undefined>;
const filters = (q: Q): Filters => ({ q: q.q, status: q.status, category: q.category, departmentId: q.departmentId, from: q.from, to: q.to, mine: q.mine, page: q.page ? Number(q.page) : undefined });

/** Expenses: raised with a quotation or bill, approved by Finance, then paid. */
@Controller('v1/expenses')
@UseGuards(AuthGuard)
export class ExpensesController {
  constructor(@Inject(AUTH_DEPS) private readonly deps: AuthDeps, @Inject(FILE_STORE) private readonly store: FileStore) {}

  /** Runs with the person's permissions loaded, and refuses anyone who holds none of the expense permissions. */
  private async run<T>(req: AuthedRequest, fn: (tx: Tx, collegeId: string, userId: string, perms: ReadonlySet<string>) => Promise<T>): Promise<T> {
    const collegeId = req.collegeId!; const userId = req.user!.userId;
    try {
      return await withTenant(this.deps.runner, { collegeId, userId }, async (tx) => {
        const perms = await userPermissions(tx, userId);
        if (!ANY.some((c) => perms.has(c))) throw new ForbiddenException('Your role cannot use expenses');
        return fn(tx, collegeId, userId, perms);
      });
    } catch (err) { return toHttpError(err); }
  }

  @Get() async list(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx, _c, u, p) => listExpenses(tx, u, p, filters(q)))); }
  @Get('summary') async summary(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx, _c, u, p) => summary(tx, u, p, filters(q)))); }
  @Get('export') async export(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx, _c, u, p) => exportExpenses(tx, u, p, filters(q)))); }

  @Get('departments') async departments(@Req() req: AuthedRequest) { return ok(await this.run(req, async (tx) => (await tx.query<{ id: string; name: string }>('select id, name from acad.departments order by name')).rows)); }

  @Get('files/:docId')
  async file(@Req() req: AuthedRequest, @Param('docId') docId: string, @Res({ passthrough: true }) res: FastifyReply) {
    const f = await this.run(req, async (tx, c, u, p) => {
      if (!(await fileVisible(tx, docId, u, p))) throw new ForbiddenException('You cannot view this file');
      return downloadDocument(tx, this.store, c, u, docId);
    });
    res.header('x-content-type-options', 'nosniff'); res.header('cache-control', 'private, no-store');
    return new StreamableFile(f.data, { type: f.mime, disposition: `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, length: f.data.length });
  }

  @Post() async create(@Req() req: AuthedRequest, @Body() b: unknown) {
    return ok({ id: await this.run(req, (tx, c, u, p) => { if (!p.has('expenses.request')) throw new ForbiddenException('Your role cannot raise expenses'); return createExpense(tx, c, u, b); }) });
  }
  @Get(':id') async one(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx, _c, u, p) => expenseDetail(tx, id, u, p))); }
  @Post(':id') async edit(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx, c, u) => updateExpense(tx, c, u, id, b)); return ok({ saved: true }); }
  @Post(':id/move') async move(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx, c, u, p) => moveExpense(tx, c, u, p, id, b)); return ok({ moved: true }); }

  @Post(':id/files')
  async upload(@Req() req: AuthedRequest & FastifyRequest, @Param('id') id: string) {
    if (!req.isMultipart()) throw new BadRequestException('Send the file as multipart form data');
    const fields: Record<string, string> = {}; let file: { name: string; data: Buffer } | null = null;
    for await (const part of req.parts({ limits: { files: 1, fileSize: MAX_BYTES + 1, fields: 4 } })) {
      if (part.type === 'file') {
        const data = await part.toBuffer();
        if (part.file.truncated || data.length > MAX_BYTES) throw new BadRequestException('The file is larger than 5 MB');
        file = { name: part.filename, data };
      } else if (typeof part.value === 'string') fields[part.fieldname] = part.value;
    }
    if (!file) throw new BadRequestException('No file was sent');
    const type = FILE_TYPES.safeParse(fields.typeCode); if (!type.success) throw new BadRequestException('typeCode: choose quotation, bill or payment_proof');
    return ok(await this.run(req, (tx, c, u, p) => attachFile(tx, this.store, c, u, p, id, type.data, file!)));
  }
}
