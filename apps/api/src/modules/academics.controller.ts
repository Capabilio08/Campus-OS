import { Body, Controller, Delete, Get, Inject, NotFoundException, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { addToCurriculum, createCourse, createDepartment, curriculumFor, importCurriculum, importCurriculumAll, curriculumOverview, listCourses, listDepartments, listRegulations, removeFromCurriculum } from './academics/catalog';
import {
  assignStudents, createOffering, createSection, eligibleStudents, listFaculty, listOfferings, listPeriods, savePeriods, listSections, removeSlot,
  sectionStudents, setSlot, timetable,
} from './academics/classes';
import { createDegree, createStream, listDegrees } from './academics/degrees';
import { editCourse, editDegree, editDepartment } from './academics/edit';
import { listPrograms } from './academics/service';
import { academicsInsights } from './insights/service';

const uuid = z.string().uuid();
const ok = <T>(data: T) => ({ success: true, data, error: null });
const assignBody = z.object({ studentIds: z.array(uuid).min(1).max(500) });

/** Courses, curriculum, sections, offerings and timetables for the college named by X-College. */
@Controller('v1/academics')
@UseGuards(AuthGuard)
export class AcademicsController {
  constructor(@Inject(AUTH_DEPS) private readonly deps: AuthDeps) {}

  private async run<T>(req: AuthedRequest, fn: (tx: Tx, collegeId: string) => Promise<T>): Promise<T> {
    const collegeId = req.collegeId!;
    try { return await withTenant(this.deps.runner, { collegeId, userId: req.user!.userId }, (tx) => fn(tx, collegeId)); }
    catch (err) { return toHttpError(err); }
  }
  private id(value: string): string { try { return uuid.parse(value); } catch (err) { return toHttpError(err); } }

  @Get('insights') @RequirePermission('acad.read')
  async insights(@Req() req: AuthedRequest) { return ok(await this.run(req, academicsInsights)); }

  @Get('catalog-programs') @RequirePermission('acad.read')
  async catalogPrograms(@Req() req: AuthedRequest) { return ok(await this.run(req, listPrograms)); }

  @Get('degrees') @RequirePermission('acad.read')
  async degrees(@Req() req: AuthedRequest) { return ok(await this.run(req, listDegrees)); }
  @Post('degrees') @RequirePermission('acad.manage')
  async addDegree(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => createDegree(tx, c, b)) }); }
  @Put('degrees/:id') @RequirePermission('acad.manage')
  async changeDegree(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx) => editDegree(tx, this.id(id), b)); return ok({ saved: true }); }
  @Put('departments/:id') @RequirePermission('acad.manage')
  async changeDepartment(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx) => editDepartment(tx, this.id(id), b)); return ok({ saved: true }); }
  @Put('courses/:id') @RequirePermission('acad.manage')
  async changeCourse(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx) => editCourse(tx, this.id(id), b)); return ok({ saved: true }); }
  @Post('streams') @RequirePermission('acad.manage')
  async addStream(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => createStream(tx, c, b)) }); }

  @Get('departments') @RequirePermission('acad.read')
  async departments(@Req() req: AuthedRequest) { return ok(await this.run(req, listDepartments)); }
  @Post('departments') @RequirePermission('acad.manage')
  async addDepartment(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => createDepartment(tx, c, b)) }); }

  @Get('courses') @RequirePermission('acad.read')
  async courses(@Req() req: AuthedRequest, @Query('q') q?: string, @Query('departmentId') d?: string) {
    return ok(await this.run(req, (tx) => listCourses(tx, { q, departmentId: d ? this.id(d) : undefined })));
  }
  @Post('courses') @RequirePermission('acad.manage')
  async addCourse(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => createCourse(tx, c, b)) }); }

  @Get('curriculum/regulations') @RequirePermission('acad.read')
  async regulations(@Req() req: AuthedRequest, @Query('programId') p: string) { return ok(await this.run(req, (tx) => listRegulations(tx, this.id(p)))); }
  @Get('curriculum') @RequirePermission('acad.read')
  async curriculum(@Req() req: AuthedRequest, @Query('programId') p: string, @Query('regulation') r: string) {
    const regulation = z.string().regex(/^[A-Z0-9-]{2,12}$/).safeParse(r);
    if (!regulation.success) return toHttpError(regulation.error);
    return ok(await this.run(req, (tx) => curriculumFor(tx, this.id(p), regulation.data)));
  }
  @Post('curriculum') @RequirePermission('acad.manage')
  async addEntry(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => addToCurriculum(tx, c, b)) }); }
  @Get('curriculum/overview') @RequirePermission('acad.read')
  async curriculumOv(@Req() req: AuthedRequest) { return ok(await this.run(req, curriculumOverview)); }
  @Post('curriculum/import-all') @RequirePermission('acad.manage')
  async importAll(@Req() req: AuthedRequest, @Body() b: unknown) { return ok(await this.run(req, (tx, c) => importCurriculumAll(tx, c, b))); }
  @Post('curriculum/import') @RequirePermission('acad.manage')
  async importEntries(@Req() req: AuthedRequest, @Body() b: unknown) { return ok(await this.run(req, (tx, c) => importCurriculum(tx, c, b))); }
  @Delete('curriculum/:id') @RequirePermission('acad.manage')
  async removeEntry(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, (tx) => removeFromCurriculum(tx, this.id(id))); return ok({ removed: true }); }

  @Get('sections') @RequirePermission('acad.read')
  async sections(@Req() req: AuthedRequest, @Query('programId') p?: string, @Query('academicYearId') y?: string) {
    return ok(await this.run(req, (tx) => listSections(tx, { programId: p ? this.id(p) : undefined, academicYearId: y ? this.id(y) : undefined })));
  }
  @Post('sections') @RequirePermission('acad.manage')
  async addSection(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => createSection(tx, c, b)) }); }

  @Get('sections/:id') @RequirePermission('acad.read')
  async section(@Req() req: AuthedRequest, @Param('id') id: string) {
    const sid = this.id(id);
    const found = await this.run(req, async (tx) => {
      const section = (await listSections(tx)).find((s) => s.id === sid);
      if (!section) return null;
      return { section, students: await sectionStudents(tx, sid), offerings: await listOfferings(tx, sid), eligible: await eligibleStudents(tx, sid) };
    });
    if (!found) throw new NotFoundException('Section not found');
    return ok(found);
  }
  @Post('sections/:id/students') @RequirePermission('acad.manage')
  async assign(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) {
    let ids: string[]; try { ids = assignBody.parse(b).studentIds; } catch (err) { return toHttpError(err); }
    return ok(await this.run(req, (tx, c) => assignStudents(tx, c, this.id(id), ids)));
  }

  @Get('faculty') @RequirePermission('acad.read')
  async faculty(@Req() req: AuthedRequest) { return ok(await this.run(req, listFaculty)); }
  @Post('offerings') @RequirePermission('acad.manage')
  async addOffering(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => createOffering(tx, c, b)) }); }

  @Put('periods') @RequirePermission('acad.manage')
  async setPeriods(@Req() req: AuthedRequest, @Body() b: unknown) { return ok(await this.run(req, (tx, c) => savePeriods(tx, c, b))); }
  @Get('periods') @RequirePermission('acad.read')
  async periods(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx, c) => listPeriods(tx, c))); }
  @Get('timetable') @RequirePermission('acad.read')
  async week(@Req() req: AuthedRequest, @Query('sectionId') s?: string, @Query('facultyId') f?: string) {
    if (!s && !f) return toHttpError(new z.ZodError([{ code: 'custom', path: ['sectionId'], message: 'Give a sectionId or a facultyId', input: undefined }]));
    return ok(await this.run(req, (tx) => timetable(tx, s ? { sectionId: this.id(s) } : { facultyId: this.id(f!) })));
  }
  @Post('timetable/slots') @RequirePermission('acad.manage')
  async addSlot(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => setSlot(tx, c, b)) }); }
  @Delete('timetable/slots/:id') @RequirePermission('acad.manage')
  async dropSlot(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, (tx) => removeSlot(tx, this.id(id))); return ok({ removed: true }); }
}
