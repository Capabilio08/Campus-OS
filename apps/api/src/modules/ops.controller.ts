import { Body, Controller, Delete, Get, Inject, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { toHttpError } from '../http-errors';
import { AUTH_DEPS, AuthGuard, RequirePermission, type AuthDeps, type AuthedRequest } from '../platform/auth.guard';
import { withTenant, type Tx } from '../platform/tenant-tx';
import { AcademicsError } from './academics/errors';
import { listOfferings, listSections } from './academics/classes';
import { attendanceDashboard, classDetail, liveBoard, roster, shortageList, takeAttendance } from './ops/attendance';
import { uuid } from './ops/common';
import { addExam, examsDashboard, listResults, listSchedule, removeExam } from './ops/exams';
import { collectFee, defaulters, feesDashboard } from './ops/fees';
import { addBlock, addRooms, deleteBlock, deleteRoom, editBlock, setRoomCapacity, addComplaint, blockDetail, hostelDashboard, listComplaints, messMenu, resolveComplaint, setMenu } from './ops/hostel';
import { addBook, issueBook, libraryDashboard, listBooks, listIssues, returnBook, deleteBook, editBook } from './ops/library';
import { listPayments, paymentsDashboard, reconcile, refund } from './ops/payments';
import {
  addApplicant, addDrive, driveDetail, editDrive, listDrives, placementsDashboard, setApplicationStatus, setDriveStatus,
} from './ops/placements';
import { dashboardData } from './ops/dashboard';
import { userPermissions } from './insights/service';
import { homeFeed, homeProfile } from './ops/home';
import { exportMyData, getPreferences, savePreferences } from './ops/prefs';
import { mySheets, pendingReviews, reviewSheet, saveSheet, sheet } from './ops/marks';
import { assignSubject, departmentOverview, notices, workload } from './ops/department';
import { decideLeave, leaveOverview, listLeave, requestLeave } from './ops/leave';
import { addPublication, myProfile, removePublication, saveMyProfile, staffProfile } from './ops/profile';
import { createRole, deleteRole, renameRole, roleMatrix, setRolePermission } from './ops/roles';
import { applyPlan, createPlan, listPlans, planOptions, setPlanActive } from './ops/feeplans';
import { campusOptions, campusStudents, setStay, setTravel } from './ops/campus';
import { addPaper, addRoute, addStop, deleteRoute, deleteStop, editRoute, editStop, moveStop, renewPaper, routeDetail, setDriver, setDriverPhone, transportDashboard, transportPeople } from './ops/transport';
import { PII, type PiiCrypto } from '../platform/pii';

const ok = <T>(data: T) => ({ success: true, data, error: null });
type Q = Record<string, string | undefined>;

/** Fees, payments, attendance, exams, transport, hostel, library and placements for the college named by X-College. */
@Controller('v1')
@UseGuards(AuthGuard)
export class OpsController {
  constructor(@Inject(AUTH_DEPS) private readonly deps: AuthDeps, @Inject(PII) private readonly pii: PiiCrypto) {}

  private async run<T>(req: AuthedRequest, fn: (tx: Tx, collegeId: string, userId: string) => Promise<T>): Promise<T> {
    const collegeId = req.collegeId!; const userId = req.user!.userId;
    try { return await withTenant(this.deps.runner, { collegeId, userId }, (tx) => fn(tx, collegeId, userId)); }
    catch (err) { return toHttpError(err); }
  }
  /** Writing your own profile is a permission the administrator gives to a role, like any other. */
  private async mayEditProfile(tx: Tx, userId: string): Promise<void> {
    if (!(await userPermissions(tx, userId)).has('profile.edit')) throw new AcademicsError('Your administrator has not given your role access to edit your own profile', 'forbidden');
  }
  private id(value: string): string { try { return uuid.parse(value); } catch (err) { return toHttpError(err); } }
  private opt(value: string | undefined): string | undefined { return value ? this.id(value) : undefined; }

  // ---- staff profiles
  @Get('me/profile')
  async meProfile(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx, _c, u) => myProfile(tx, u))); }
  @Post('me/profile')
  async meProfileSave(@Req() req: AuthedRequest, @Body() b: unknown) { await this.run(req, async (tx, c, u) => { await this.mayEditProfile(tx, u); await saveMyProfile(tx, c, u, b); }); return ok({ saved: true }); }
  @Get('me/preferences')
  async mePrefs(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx, _c, u) => getPreferences(tx, u))); }
  @Post('me/preferences')
  async mePrefsSave(@Req() req: AuthedRequest, @Body() b: unknown) { return ok(await this.run(req, (tx, _c, u) => savePreferences(tx, u, b))); }
  @Get('me/export')
  async meExport(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx, _c, u) => exportMyData(tx, u))); }
  @Post('me/publications')
  async mePublicationAdd(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, async (tx, c, u) => { await this.mayEditProfile(tx, u); return addPublication(tx, c, u, b); }) }); }
  @Delete('me/publications/:id')
  async mePublicationRemove(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, (tx, _c, u) => removePublication(tx, u, this.id(id))); return ok({ removed: true }); }

  // ---- student leave and on-duty
  @Get('attendance/leave/overview') @RequirePermission('attendance.read')
  async leaveOver(@Req() req: AuthedRequest) { return ok(await this.run(req, leaveOverview)); }
  @Get('attendance/leave') @RequirePermission('attendance.read')
  async leaveList(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx) => listLeave(tx, { status: q.status, page: Number(q.page) }))); }
  @Post('attendance/leave') @RequirePermission('leave.request')
  async leaveRequest(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c, u) => requestLeave(tx, c, u, b)) }); }
  @Post('attendance/leave/decide') @RequirePermission('leave.approve')
  async leaveDecide(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ status: await this.run(req, (tx, _c, u) => decideLeave(tx, u, b)) }); }

  @Get('hr/staff/:id/profile') @RequirePermission('hr.read')
  async staffProfileOf(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx) => staffProfile(tx, this.id(id)))); }

  // ---- dashboard
  @Get('dashboard')
  async dashboard(@Req() req: AuthedRequest, @Query('days') days?: string) {
    return ok(await this.run(req, async (tx, _c, u) => {
      const scoped = (await tx.query<{ s: boolean }>('select platform.is_scoped_staff() as s')).rows[0]!.s;
      const hod = scoped && (await tx.query('select 1 from platform.memberships m join platform.roles r on r.id = m.role_id where m.user_id = $1 and m.status = \'active\' and r.code = \'hod\'', [u])).rows.length > 0;
      return dashboardData(tx, await userPermissions(tx, u), Number(days), { userId: u, scope: !scoped ? 'all' : hod ? 'department' : 'mine' });
    }));
  }

  // ---- department (head of department) and notifications
  @Get('department') @RequirePermission('workload.assign')
  async department(@Req() req: AuthedRequest) { return ok(await this.run(req, async (tx, _c, u) => ({ ...(await departmentOverview(tx, u)), workload: await workload(tx) }))); }
  @Post('department/assign') @RequirePermission('workload.assign')
  async departmentAssign(@Req() req: AuthedRequest, @Body() b: unknown) { return ok(await this.run(req, (tx, c) => assignSubject(tx, c, b))); }
  @Get('notifications')
  async notificationsFeed(@Req() req: AuthedRequest) { return ok(await this.run(req, async (tx, _c, u) => notices(tx, u, await userPermissions(tx, u)))); }

  // ---- home
  @Get('home')
  async home(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx, _c, u) => homeProfile(tx, u))); }

  @Get('home/feed')
  async homeFeedRoute(@Req() req: AuthedRequest) {
    return ok(await this.run(req, async (tx, _c, u) => {
      const perms = await userPermissions(tx, u);
      const scoped = (await tx.query<{ s: boolean }>('select platform.is_scoped_staff() as s')).rows[0]!.s;
      const hod = scoped && (await tx.query(`select 1 from platform.memberships m join platform.roles r on r.id = m.role_id where m.user_id = $1 and m.status = 'active' and r.code = 'hod'`, [u])).rows.length > 0;
      return homeFeed(tx, u, { scope: !scoped ? 'all' : hod ? 'department' : 'mine', payments: perms.has('payments.read'), complaints: perms.has('hostel.read') });
    }));
  }

  // ---- fees
  @Get('fees/dashboard') @RequirePermission('fees.read')
  async feesDash(@Req() req: AuthedRequest) { return ok(await this.run(req, feesDashboard)); }
  @Get('fees/defaulters') @RequirePermission('fees.read')
  async feesDefaulters(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx) => defaulters(tx, { q: q.q, programId: this.opt(q.programId), page: Number(q.page) }))); }
  // fee plans: what the college charges, billed to students automatically
  @Get('fees/plans') @RequirePermission('fees.read')
  async feePlans(@Req() req: AuthedRequest, @Query('q') q?: string) { return ok(await this.run(req, (tx) => listPlans(tx, { q: q?.slice(0, 80) }))); }
  @Get('fees/plans/options') @RequirePermission('fees.manage')
  async feePlanOptions(@Req() req: AuthedRequest) { return ok(await this.run(req, planOptions)); }
  @Post('fees/plans') @RequirePermission('fees.manage')
  async feePlanAdd(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => createPlan(tx, c, b)) }); }
  @Post('fees/plans/:id/apply') @RequirePermission('fees.manage')
  async feePlanApply(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx, c) => applyPlan(tx, c, this.id(id)))); }
  @Post('fees/plans/:id/active') @RequirePermission('fees.manage')
  async feePlanActive(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: { active?: boolean }) { await this.run(req, (tx) => setPlanActive(tx, this.id(id), b?.active === true)); return ok({ saved: true }); }
  @Post('fees/collect/:studentId') @RequirePermission('fees.manage')
  async feesCollect(@Req() req: AuthedRequest, @Param('studentId') s: string, @Body() b: unknown) { return ok(await this.run(req, (tx, c) => collectFee(tx, c, this.id(s), b))); }

  // ---- payments and reconciliation
  @Get('payments/dashboard') @RequirePermission('payments.read')
  async paymentsDash(@Req() req: AuthedRequest) { return ok(await this.run(req, paymentsDashboard)); }
  @Get('payments') @RequirePermission('payments.read')
  async payments(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx) => listPayments(tx, { status: q.status, reconciled: q.reconciled, q: q.q, page: Number(q.page) }))); }
  @Post('payments/reconcile') @RequirePermission('payments.manage')
  async paymentsReconcile(@Req() req: AuthedRequest, @Body() b: unknown) {
    const ids = z.object({ ids: z.array(uuid).max(500).optional() }).safeParse(b ?? {});
    if (!ids.success) return toHttpError(ids.error);
    return ok({ reconciled: await this.run(req, (tx) => reconcile(tx, ids.data.ids)) });
  }
  @Post('payments/:id/refund') @RequirePermission('payments.manage')
  async paymentsRefund(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, (tx) => refund(tx, this.id(id))); return ok({ refunded: true }); }

  // ---- attendance
  @Get('attendance/dashboard') @RequirePermission('attendance.read')
  async attendanceDash(@Req() req: AuthedRequest) { return ok(await this.run(req, attendanceDashboard)); }
  @Get('attendance/shortage') @RequirePermission('attendance.read')
  async shortage(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx) => shortageList(tx, { programId: this.opt(q.programId), q: q.q, page: Number(q.page) }))); }
  @Get('attendance/sections') @RequirePermission('attendance.manage')
  async attendanceSections(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx) => listSections(tx))); }
  @Get('attendance/sections/:id/offerings') @RequirePermission('attendance.manage')
  async attendanceOfferings(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx) => listOfferings(tx, this.id(id)))); }
  @Get('attendance/roster') @RequirePermission('attendance.manage')
  async attendanceRoster(@Req() req: AuthedRequest, @Query() q: Q) {
    const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(q.date);
    if (!date.success) return toHttpError(date.error);
    return ok(await this.run(req, (tx) => roster(tx, this.id(q.offeringId ?? ''), date.data, Number(q.period) || 0)));
  }
  @Post('attendance/take') @RequirePermission('attendance.manage')
  async attendanceTake(@Req() req: AuthedRequest, @Body() b: unknown) {
    return ok(await this.run(req, (tx, c, u) => takeAttendance(tx, c, u, b)));
  }
  @Get('attendance/board') @RequirePermission('attendance.read')
  async attendanceBoard(@Req() req: AuthedRequest, @Query('date') date?: string, @Query('scope') scope?: string) {
    return ok(await this.run(req, async (tx, _c, u) => {
      const scoped = (await tx.query<{ s: boolean }>('select platform.is_scoped_staff() as s')).rows[0]!.s;
      const hod = scoped && (await tx.query(`select 1 from platform.memberships m join platform.roles r on r.id = m.role_id where m.user_id = $1 and m.status = 'active' and r.code = 'hod'`, [u])).rows.length > 0;
      // a teacher sees their own classes only; a head of department their department; everyone else the whole college
      return liveBoard(tx, { date, viewerId: u, departmentOf: hod || scope === 'department' ? u : undefined, mineOnly: scoped && !hod ? u : undefined });
    }));
  }
  @Get('attendance/mine') @RequirePermission('attendance.manage')
  async attendanceMine(@Req() req: AuthedRequest, @Query('date') date?: string) { return ok(await this.run(req, (tx, _c, u) => liveBoard(tx, { date, mineOnly: u, viewerId: u }))); }
  @Get('attendance/class') @RequirePermission('attendance.read')
  async attendanceClass(@Req() req: AuthedRequest, @Query() q: Q) {
    return ok(await this.run(req, (tx, _c, u) => classDetail(tx, this.id(q.offeringId ?? ''), Number(q.period) || 0, q.date ?? '', u)));
  }

  // ---- exams
  @Get('exams/dashboard') @RequirePermission('exams.read')
  async examsDash(@Req() req: AuthedRequest) { return ok(await this.run(req, examsDashboard)); }
  @Get('exams/results') @RequirePermission('exams.read')
  async examResults(@Req() req: AuthedRequest, @Query() q: Q) {
    return ok(await this.run(req, (tx) => listResults(tx, { programId: this.opt(q.programId), semester: q.semester ? Number(q.semester) : undefined, result: q.result, q: q.q, page: Number(q.page) })));
  }
  @Get('exams/schedule') @RequirePermission('exams.read')
  async examSchedule(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx) => listSchedule(tx, { programId: this.opt(q.programId) }))); }
  @Post('exams/schedule') @RequirePermission('exams.manage')
  async examAdd(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => addExam(tx, c, b)) }); }
  @Delete('exams/schedule/:id') @RequirePermission('exams.manage')
  async examRemove(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, (tx) => removeExam(tx, this.id(id))); return ok({ removed: true }); }

  // ---- marks: teachers enter, heads of department approve
  @Get('exams/marks/mine') @RequirePermission('exams.enter')
  async marksMine(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx, _c, u) => mySheets(tx, u))); }
  @Get('exams/marks/sheet') @RequirePermission('exams.read')
  async marksSheet(@Req() req: AuthedRequest, @Query('offeringId') id: string) { return ok(await this.run(req, (tx, _c, u) => sheet(tx, this.id(id ?? ''), u))); }
  @Post('exams/marks/save') @RequirePermission('exams.enter')
  async marksSave(@Req() req: AuthedRequest, @Body() b: unknown) { return ok(await this.run(req, (tx, c, u) => saveSheet(tx, c, u, b))); }
  @Get('exams/marks/reviews') @RequirePermission('exams.approve')
  async marksReviews(@Req() req: AuthedRequest) { return ok(await this.run(req, (tx, _c, u) => pendingReviews(tx, u))); }
  @Post('exams/marks/review') @RequirePermission('exams.approve')
  async marksReview(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ status: await this.run(req, (tx, _c, u) => reviewSheet(tx, u, b)) }); }

  // ---- where students stay and how they travel (hostel and bus assignment)
  private async mayAssign(tx: Tx, userId: string): Promise<void> {
    const p = await userPermissions(tx, userId);
    if (!p.has('transport.manage') && !p.has('hostel.manage')) throw new AcademicsError('Your role cannot assign hostel rooms or bus routes', 'forbidden');
  }
  /** Blocks with rooms and free beds, routes with stops: what the assignment forms choose from. */
  @Get('campus/options')
  async campusOpts(@Req() req: AuthedRequest) { return ok(await this.run(req, async (tx, _c, u) => { await this.mayAssign(tx, u); return campusOptions(tx); })); }
  /** Student search for the pickers, with where each student is now. */
  @Get('campus/students')
  async campusFind(@Req() req: AuthedRequest, @Query('q') q = '') { return ok(await this.run(req, async (tx, _c, u) => { await this.mayAssign(tx, u); return campusStudents(tx, String(q).slice(0, 80)); })); }
  @Put('students/:id/stay') @RequirePermission('hostel.manage')
  async studentStay(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok(await this.run(req, (tx, c, u) => setStay(tx, c, u, this.id(id), b))); }
  @Put('students/:id/travel') @RequirePermission('transport.manage')
  async studentTravel(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok(await this.run(req, (tx, c, u) => setTravel(tx, c, u, this.id(id), b))); }

  // ---- hostel setup: blocks and rooms
  @Post('hostel/blocks') @RequirePermission('hostel.manage')
  async blockAdd(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => addBlock(tx, c, b)) }); }
  @Put('hostel/blocks/:id') @RequirePermission('hostel.manage')
  async blockEdit(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx) => editBlock(tx, this.id(id), b)); return ok({ saved: true }); }
  @Delete('hostel/blocks/:id') @RequirePermission('hostel.manage')
  async blockDelete(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, (tx) => deleteBlock(tx, this.id(id))); return ok({ deleted: true }); }
  @Post('hostel/blocks/:id/rooms') @RequirePermission('hostel.manage')
  async roomsAdd(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok(await this.run(req, (tx, c) => addRooms(tx, c, this.id(id), b))); }
  @Put('hostel/blocks/:id/rooms/:roomNo') @RequirePermission('hostel.manage')
  async roomBeds(@Req() req: AuthedRequest, @Param('id') id: string, @Param('roomNo') roomNo: string, @Body() b: unknown) { await this.run(req, (tx) => setRoomCapacity(tx, this.id(id), roomNo, b)); return ok({ saved: true }); }
  @Delete('hostel/blocks/:id/rooms/:roomNo') @RequirePermission('hostel.manage')
  async roomDelete(@Req() req: AuthedRequest, @Param('id') id: string, @Param('roomNo') roomNo: string) { await this.run(req, (tx) => deleteRoom(tx, this.id(id), roomNo)); return ok({ deleted: true }); }

  // ---- transport setup: stops, and changing or removing a route
  @Put('transport/routes/:id') @RequirePermission('transport.manage')
  async routeEdit(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx) => editRoute(tx, this.id(id), b)); return ok({ saved: true }); }
  @Delete('transport/routes/:id') @RequirePermission('transport.manage')
  async routeDelete(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, (tx) => deleteRoute(tx, this.id(id))); return ok({ deleted: true }); }
  @Post('transport/routes/:id/stops') @RequirePermission('transport.manage')
  async stopAdd(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => addStop(tx, c, this.id(id), b)) }); }
  @Put('transport/routes/:id/stops/:stopId') @RequirePermission('transport.manage')
  async stopEdit(@Req() req: AuthedRequest, @Param('id') id: string, @Param('stopId') stopId: string, @Body() b: unknown) { await this.run(req, (tx) => editStop(tx, this.id(id), this.id(stopId), b)); return ok({ saved: true }); }
  @Post('transport/routes/:id/stops/:stopId/move') @RequirePermission('transport.manage')
  async stopMove(@Req() req: AuthedRequest, @Param('id') id: string, @Param('stopId') stopId: string, @Body() b: { dir?: string }) { await this.run(req, (tx) => moveStop(tx, this.id(id), this.id(stopId), b?.dir === 'up' ? 'up' : 'down')); return ok({ moved: true }); }
  @Delete('transport/routes/:id/stops/:stopId') @RequirePermission('transport.manage')
  async stopDelete(@Req() req: AuthedRequest, @Param('id') id: string, @Param('stopId') stopId: string) { await this.run(req, (tx) => deleteStop(tx, this.id(id), this.id(stopId))); return ok({ deleted: true }); }

  // ---- transport
  @Get('transport/dashboard') @RequirePermission('transport.read')
  async transportDash(@Req() req: AuthedRequest) { return ok(await this.run(req, transportDashboard)); }
  @Get('transport/routes/:id') @RequirePermission('transport.read')
  async transportRoute(@Req() req: AuthedRequest, @Param('id') id: string, @Query('q') q?: string, @Query('stop') stop?: string) { return ok(await this.run(req, (tx) => routeDetail(tx, this.id(id), { q: q?.slice(0, 80), stop: stop?.slice(0, 60) }))); }
  /** Staff matching the Driver box, with their mobile number. */
  @Get('transport/people') @RequirePermission('transport.manage')
  async transportPeople(@Req() req: AuthedRequest, @Query('q') q = '') { return ok(await this.run(req, (tx) => transportPeople(tx, this.pii, String(q).slice(0, 80)))); }
  @Post('transport/routes/:id/papers') @RequirePermission('transport.manage')
  async transportAddPaper(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => addPaper(tx, c, this.id(id), b)) }); }
  /** Enter the new deadline once a paper has been renewed. */
  @Post('transport/routes/:id/renew') @RequirePermission('transport.manage')
  async transportRenew(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok(await this.run(req, (tx, c, u) => renewPaper(tx, c, u, this.id(id), b))); }
  @Put('transport/routes/:id/driver') @RequirePermission('transport.manage')
  async transportDriver(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok(await this.run(req, (tx, c, u) => setDriver(tx, c, u, this.id(id), b))); }
  /** The driver's new mobile number: kept on their staff record, so People and every route show the latest one. */
  @Put('transport/routes/:id/driver-phone') @RequirePermission('transport.manage')
  async transportDriverPhone(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { return ok(await this.run(req, (tx, c, u) => setDriverPhone(tx, this.pii, c, u, this.id(id), b))); }
  @Post('transport/routes') @RequirePermission('transport.manage')
  async transportAdd(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => addRoute(tx, c, b)) }); }

  // ---- hostel and mess
  @Get('hostel/dashboard') @RequirePermission('hostel.read')
  async hostelDash(@Req() req: AuthedRequest) { return ok(await this.run(req, hostelDashboard)); }
  @Get('hostel/blocks/:id') @RequirePermission('hostel.read')
  async hostelBlock(@Req() req: AuthedRequest, @Param('id') id: string, @Query('q') q?: string) { return ok(await this.run(req, (tx) => blockDetail(tx, this.id(id), { q: q?.slice(0, 80) }))); }
  @Get('hostel/mess') @RequirePermission('hostel.read')
  async hostelMess(@Req() req: AuthedRequest) { return ok(await this.run(req, messMenu)); }
  @Post('hostel/mess') @RequirePermission('hostel.manage')
  async hostelSetMess(@Req() req: AuthedRequest, @Body() b: unknown) { await this.run(req, (tx, c) => setMenu(tx, c, b)); return ok({ saved: true }); }
  @Get('hostel/complaints') @RequirePermission('hostel.read')
  async hostelComplaints(@Req() req: AuthedRequest, @Query('status') s?: string) { return ok(await this.run(req, (tx) => listComplaints(tx, s))); }
  @Post('hostel/complaints') @RequirePermission('hostel.manage')
  async hostelAddComplaint(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => addComplaint(tx, c, b)) }); }
  @Post('hostel/complaints/:id/resolve') @RequirePermission('hostel.manage')
  async hostelResolve(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, (tx) => resolveComplaint(tx, this.id(id))); return ok({ resolved: true }); }

  // ---- library
  @Get('library/dashboard') @RequirePermission('library.read')
  async libraryDash(@Req() req: AuthedRequest) { return ok(await this.run(req, libraryDashboard)); }
  @Get('library/books') @RequirePermission('library.read')
  async libraryBooks(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx) => listBooks(tx, { q: q.q, category: q.category, page: Number(q.page) }))); }
  @Put('library/books/:id') @RequirePermission('library.manage')
  async bookEdit(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx) => editBook(tx, this.id(id), b)); return ok({ saved: true }); }
  @Delete('library/books/:id') @RequirePermission('library.manage')
  async bookDelete(@Req() req: AuthedRequest, @Param('id') id: string) { await this.run(req, (tx) => deleteBook(tx, this.id(id))); return ok({ deleted: true }); }
  @Post('library/books') @RequirePermission('library.manage')
  async libraryAddBook(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => addBook(tx, c, b)) }); }
  @Get('library/issues') @RequirePermission('library.read')
  async libraryIssues(@Req() req: AuthedRequest, @Query() q: Q) { return ok(await this.run(req, (tx) => listIssues(tx, { view: q.view, q: q.q, page: Number(q.page) }))); }
  @Post('library/issue') @RequirePermission('library.manage')
  async libraryIssue(@Req() req: AuthedRequest, @Body() b: unknown) { return ok(await this.run(req, (tx, c) => issueBook(tx, c, b))); }
  @Post('library/return/:id') @RequirePermission('library.manage')
  async libraryReturn(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx) => returnBook(tx, this.id(id)))); }

  // ---- placements
  @Get('placements/dashboard') @RequirePermission('placements.read')
  async placementsDash(@Req() req: AuthedRequest) { return ok(await this.run(req, placementsDashboard)); }
  @Get('placements/drives') @RequirePermission('placements.read')
  async drives(@Req() req: AuthedRequest, @Query('status') s?: string) { return ok(await this.run(req, (tx) => listDrives(tx, s))); }
  @Post('placements/drives') @RequirePermission('placements.manage')
  async driveAdd(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ id: await this.run(req, (tx, c) => addDrive(tx, c, b)) }); }
  @Put('placements/drives/:id') @RequirePermission('placements.manage')
  async driveEdit(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx) => editDrive(tx, this.id(id), b)); return ok({ saved: true }); }
  @Get('placements/drives/:id') @RequirePermission('placements.read')
  async drive(@Req() req: AuthedRequest, @Param('id') id: string) { return ok(await this.run(req, (tx) => driveDetail(tx, this.id(id)))); }
  @Post('placements/drives/:id/status') @RequirePermission('placements.manage')
  async driveStatus(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx) => setDriveStatus(tx, this.id(id), b)); return ok({ saved: true }); }
  @Post('placements/drives/:id/applicants') @RequirePermission('placements.manage')
  async driveApplicant(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx, c) => addApplicant(tx, c, this.id(id), b)); return ok({ added: true }); }
  @Post('placements/applications/:id/status') @RequirePermission('placements.manage')
  async applicationStatus(@Req() req: AuthedRequest, @Param('id') id: string, @Body() b: unknown) { await this.run(req, (tx) => setApplicationStatus(tx, this.id(id), b)); return ok({ saved: true }); }

  // ---- roles and permissions
  @Get('roles/matrix') @RequirePermission('platform.roles_read')
  async rolesMatrix(@Req() req: AuthedRequest) { return ok(await this.run(req, roleMatrix)); }
  @Post('roles') @RequirePermission('platform.roles_write')
  async rolesCreate(@Req() req: AuthedRequest, @Body() b: unknown) { return ok({ code: await this.run(req, (tx, c) => createRole(tx, c, b)) }); }
  @Post('roles/:code/rename') @RequirePermission('platform.roles_write')
  async rolesRename(@Req() req: AuthedRequest, @Param('code') code: string, @Body() b: unknown) { await this.run(req, (tx) => renameRole(tx, code, b)); return ok({ saved: true }); }
  @Delete('roles/:code') @RequirePermission('platform.roles_write')
  async rolesDelete(@Req() req: AuthedRequest, @Param('code') code: string) { await this.run(req, (tx) => deleteRole(tx, code)); return ok({ removed: true }); }
  @Post('roles/:code/permissions') @RequirePermission('platform.roles_write')
  async rolesGrant(@Req() req: AuthedRequest, @Param('code') code: string, @Body() b: unknown) {
    await this.run(req, (tx, c) => setRolePermission(tx, c, code, b));
    return ok({ saved: true });
  }
}
