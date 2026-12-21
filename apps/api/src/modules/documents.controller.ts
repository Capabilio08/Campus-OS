import {
  BadRequestException, Body, Controller, Get, Inject, Param, Post, Put, Query, Req, Res, StreamableFile, UseGuards,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { FILE_STORE, type FileStore } from './documents/file-store';
import {
  MAX_BYTES, checklist, documentHistory, downloadDocument, entitySchema, listPending, listTypes, reviewDocument, saveType, uploadDocument,
} from './documents/service';

const uuid = z.string().uuid();
const reviewBody = z.object({ decision: z.enum(['verified', 'rejected']), note: z.string().max(500).optional() });
const ok = <T>(data: T) => ({ success: true, data, error: null });

@Controller('v1/documents')
@UseGuards(AuthGuard)
export class DocumentsController {
  constructor(
    @Inject(AUTH_DEPS) private readonly deps: AuthDeps,
    @Inject(FILE_STORE) private readonly store: FileStore,
  ) {}

  private async run<T>(req: AuthedRequest, fn: (tx: Tx, collegeId: string, userId: string) => Promise<T>): Promise<T> {
    const collegeId = req.collegeId!; const userId = req.user!.userId;
    try { return await withTenant(this.deps.runner, { collegeId, userId }, (tx) => fn(tx, collegeId, userId)); }
    catch (err) { return toHttpError(err); }
  }

  @Get('types') @RequirePermission('documents.read')
  async types(@Req() req: AuthedRequest, @Query('appliesTo') appliesTo?: string) {
    return ok(await this.run(req, (tx) => listTypes(tx, appliesTo)));
  }

  @Put('types') @RequirePermission('documents.manage')
  async putType(@Req() req: AuthedRequest, @Body() body: unknown) {
    await this.run(req, (tx, c) => saveType(tx, c, body));
    return ok({ saved: true });
  }

  @Get('pending') @RequirePermission('documents.verify')
  async pending(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx) => listPending(tx))); }

  @Get('checklist') @RequirePermission('documents.read')
  async list(@Req() req: AuthedRequest, @Query('entityType') t: string, @Query('entityId') id: string) {
    const e = entitySchema.parse({ entityType: t, entityId: id });
    return ok(await this.run(req, (tx) => checklist(tx, e.entityType, e.entityId)));
  }

  @Post('upload') @RequirePermission('documents.upload')
  async upload(@Req() req: AuthedRequest & FastifyRequest) {
    if (!req.isMultipart()) throw new BadRequestException('Send the file as multipart form data');
    const fields: Record<string, string> = {};
    let file: { name: string; data: Buffer } | null = null;
    for await (const part of req.parts({ limits: { files: 1, fileSize: MAX_BYTES + 1, fields: 6 } })) {
      if (part.type === 'file') {
        const data = await part.toBuffer();
        if (part.file.truncated || data.length > MAX_BYTES) throw new BadRequestException('The file is larger than 5 MB');
        file = { name: part.filename, data };
      } else if (typeof part.value === 'string') {
        fields[part.fieldname] = part.value;
      }
    }
    if (!file) throw new BadRequestException('No file was sent');
    const e = (() => { try { return entitySchema.parse({ entityType: fields.entityType, entityId: fields.entityId }); } catch (err) { return toHttpError(err); } })();
    if (e.entityType === 'expense') throw new BadRequestException('Expense files are added from the expense itself');
    const typeCode = z.string().regex(/^[a-z0-9_]{2,40}$/).safeParse(fields.typeCode);
    if (!typeCode.success) throw new BadRequestException('typeCode: invalid');
    return ok(await this.run(req, (tx, c, u) => uploadDocument(tx, this.store, c, u,
      { entityType: e.entityType, entityId: e.entityId, typeCode: typeCode.data, filename: file!.name, data: file!.data })));
  }

  @Post(':id/review') @RequirePermission('documents.verify')
  async review(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    let b: z.infer<typeof reviewBody>; let docId: string;
    try { b = reviewBody.parse(body); docId = uuid.parse(id); } catch (err) { return toHttpError(err); }
    await this.run(req, (tx, c, u) => reviewDocument(tx, c, u, docId, b.decision, b.note));
    return ok({ status: b.decision });
  }

  @Get(':id/history') @RequirePermission('documents.read')
  async history(@Req() req: AuthedRequest, @Param('id') id: string) {
    let docId: string; try { docId = uuid.parse(id); } catch (err) { return toHttpError(err); }
    return ok(await this.run(req, (tx) => documentHistory(tx, docId)));
  }

  @Get(':id/download') @RequirePermission('documents.read')
  async download(@Req() req: AuthedRequest, @Param('id') id: string, @Res({ passthrough: true }) res: FastifyReply) {
    let docId: string; try { docId = uuid.parse(id); } catch (err) { return toHttpError(err); }
    const f = await this.run(req, (tx, c, u) => downloadDocument(tx, this.store, c, u, docId));
    res.header('x-content-type-options', 'nosniff');
    res.header('cache-control', 'private, no-store');
    return new StreamableFile(f.data, {
      type: f.mime,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      length: f.data.length,
    });
  }
}
