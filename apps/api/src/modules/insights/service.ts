import type { Tx } from '../../platform/tenant-tx';

const n = (v: unknown): number => Number(v ?? 0);

/** Permissions the user holds in the current college (through active memberships). */
export async function userPermissions(tx: Tx, userId: string): Promise<Set<string>> {
  const r = await tx.query<{ permission_code: string }>(
    `select distinct rp.permission_code from platform.memberships m
       join platform.role_permissions rp on rp.role_id = m.role_id and rp.college_id = m.college_id
      where m.user_id = $1 and m.status = 'active'`, [userId]);
  return new Set(r.rows.map((x) => x.permission_code));
}

export interface AdmissionsInsights {
  byStatus: Record<string, number>;
  byProgram: { program: string; year: string; total: number; verified: number; offered: number; enrolled: number }[];
  seats: { program: string; year: string; seats: number; taken: number }[];
  recent: { application_no: string; applicant_name: string; to_status: string; created_at: string }[];
}

export async function admissionsInsights(tx: Tx): Promise<AdmissionsInsights> {
  const status = await tx.query<{ status: string; c: number }>('select status, count(*)::int as c from adm.applications group by status');
  const byProgram = await tx.query<AdmissionsInsights['byProgram'][number]>(
    `select p.code as program, y.label as year, count(*)::int as total,
            count(*) filter (where a.status = 'verified')::int as verified,
            count(*) filter (where a.status in ('offered','accepted'))::int as offered,
            count(*) filter (where a.status = 'enrolled')::int as enrolled
       from adm.applications a join acad.programs p on p.id = a.program_id join acad.academic_years y on y.id = a.academic_year_id
      group by p.code, y.label order by y.label desc, p.code`);
  const seats = await tx.query<AdmissionsInsights['seats'][number]>(
    `select p.code as program, y.label as year, sm.seats,
            (select count(*)::int from adm.applications a
              where a.program_id = sm.program_id and a.academic_year_id = sm.academic_year_id
                and a.status in ('offered','accepted','enrolled')) as taken
       from adm.seat_matrix sm join acad.programs p on p.id = sm.program_id join acad.academic_years y on y.id = sm.academic_year_id
      order by y.label desc, p.code`);
  const recent = await tx.query<AdmissionsInsights['recent'][number]>(
    `select a.application_no, a.applicant_name, e.to_status, e.created_at::text
       from adm.application_events e join adm.applications a on a.id = e.application_id
      order by e.id desc limit 8`);
  return { byStatus: Object.fromEntries(status.rows.map((r) => [r.status, n(r.c)])), byProgram: byProgram.rows, seats: seats.rows, recent: recent.rows };
}

export interface StudentsInsights {
  total: number;
  byStatus: Record<string, number>;
  byProgram: { program: string; count: number }[];
  byGender: { gender: string; count: number }[];
  recent: { admission_no: string; full_name: string; created_at: string }[];
}

export async function studentsInsights(tx: Tx): Promise<StudentsInsights> {
  const status = await tx.query<{ status: string; c: number }>('select status, count(*)::int as c from sis.students group by status');
  const program = await tx.query<{ program: string; count: number }>(
    `select p.code as program, count(*)::int as count from sis.students s join acad.programs p on p.id = s.program_id where s.status = 'active' group by p.code order by count desc, p.code`);
  const gender = await tx.query<{ gender: string; count: number }>(
    `select coalesce(gender, 'not stated') as gender, count(*)::int as count from sis.students where status = 'active' group by 1 order by count desc`);
  const recent = await tx.query<StudentsInsights['recent'][number]>(
    `select admission_no, full_name, created_at::text from sis.students where status = 'active' order by created_at desc limit 6`);
  const byStatus = Object.fromEntries(status.rows.map((r) => [r.status, n(r.c)]));
  return {
    total: n(byStatus.active), byStatus, // the college's students are the ones studying now; graduated, withdrawn and suspended are shown beside it
    byProgram: program.rows, byGender: gender.rows, recent: recent.rows,
  };
}

export interface PeopleInsights {
  total: number;
  suspended: number;
  byRole: { role: string; count: number }[];
  recentInvites: { name: string | null; role: string | null; by: string | null; created_at: string }[];
}

export async function peopleInsights(tx: Tx): Promise<PeopleInsights> {
  const roles = await tx.query<{ role: string; count: number }>(
    `select r.code as role, count(*)::int as count from platform.memberships m join platform.roles r on r.id = m.role_id
      where m.status = 'active' group by r.code order by count desc, r.code`);
  const people = await tx.query<{ total: number; suspended: number }>(
    `select count(distinct user_id) filter (where status = 'active')::int as total,
            count(distinct user_id) filter (where status = 'suspended')::int as suspended from platform.memberships`);
  const recent = await tx.query<PeopleInsights['recentInvites'][number]>(
    `select u.full_name as name, l.data->>'role' as role, a.full_name as by, l.created_at::text
       from platform.audit_log l
       left join platform.users u on u.id::text = l.data->>'user'
       left join platform.users a on a.id = l.actor_id
      where l.action = 'member.invite' order by l.id desc limit 6`);
  return { total: n(people.rows[0]?.total), suspended: n(people.rows[0]?.suspended), byRole: roles.rows, recentInvites: recent.rows };
}

export interface NotificationsInsights {
  byStatus: Record<string, number>;
  byChannel: { channel: string; count: number }[];
  templates: number;
  recentFailures: { channel: string; template_code: string; attempts: number; last_error: string | null; created_at: string }[];
}

export async function notificationsInsights(tx: Tx): Promise<NotificationsInsights> {
  const status = await tx.query<{ status: string; c: number }>('select status, count(*)::int as c from platform.notifications group by status');
  const channel = await tx.query<{ channel: string; count: number }>(
    'select channel, count(*)::int as count from platform.notifications group by channel order by count desc');
  const templates = await tx.query<{ c: number }>('select count(*)::int as c from platform.notification_templates');
  const failures = await tx.query<NotificationsInsights['recentFailures'][number]>(
    `select channel, template_code, attempts, last_error, created_at::text from platform.notifications
      where status = 'failed' order by created_at desc limit 5`);
  return {
    byStatus: Object.fromEntries(status.rows.map((r) => [r.status, n(r.c)])), byChannel: channel.rows,
    templates: n(templates.rows[0]?.c), recentFailures: failures.rows,
  };
}

export interface ApprovalsInsights {
  pending: number;
  approved30d: number;
  rejected30d: number;
  oldestPendingHours: number | null;
  chains: { code: string; name: string; version: number; steps: number }[];
}

export async function approvalsInsights(tx: Tx): Promise<ApprovalsInsights> {
  const c = await tx.query<{ pending: number; approved: number; rejected: number; oldest: number | null }>(
    `select count(*) filter (where status = 'pending')::int as pending,
            count(*) filter (where status = 'approved' and closed_at > now() - interval '30 days')::int as approved,
            count(*) filter (where status = 'rejected' and closed_at > now() - interval '30 days')::int as rejected,
            (extract(epoch from now() - min(created_at) filter (where status = 'pending')) / 3600)::int as oldest
       from platform.workflow_requests`);
  const chains = await tx.query<ApprovalsInsights['chains'][number]>(
    `select d.code, d.name, d.version, (select count(*)::int from platform.workflow_steps s where s.definition_id = d.id) as steps
       from platform.workflow_definitions d
      where d.is_active and d.version = (select max(version) from platform.workflow_definitions x where x.code = d.code and x.is_active)
      order by d.code`);
  const r = c.rows[0];
  return { pending: n(r?.pending), approved30d: n(r?.approved), rejected30d: n(r?.rejected), oldestPendingHours: r?.oldest ?? null, chains: chains.rows };
}

export interface Overview {
  admissions?: { applications: number; awaitingVerification: number };
  students?: { total: number };
  people?: { total: number };
  notifications?: { queued: number; failed: number };
  approvals?: { pending: number };
  documents?: { pending: number };
  academics?: { sections: number; unscheduled: number };
  hr?: { teaching: number; nonTeaching: number };
}

/** One small number set per module the user is allowed to see, for the Home cards. */
export async function overview(tx: Tx, userId: string): Promise<Overview> {
  const perms = await userPermissions(tx, userId);
  const out: Overview = {};
  if (perms.has('admissions.read')) {
    const r = await tx.query<{ a: number; v: number }>(
      `select count(*)::int as a, count(*) filter (where status = 'submitted')::int as v from adm.applications`);
    out.admissions = { applications: n(r.rows[0]?.a), awaitingVerification: n(r.rows[0]?.v) };
  }
  if (perms.has('students.read')) {
    out.students = { total: n((await tx.query<{ c: number }>(`select count(*)::int as c from sis.students where status = 'active'`)).rows[0]?.c) };
  }
  if (perms.has('platform.members_read')) {
    out.people = { total: n((await tx.query<{ c: number }>(`select count(distinct user_id)::int as c from platform.memberships where status = 'active'`)).rows[0]?.c) };
  }
  if (perms.has('notifications.send')) {
    const r = await tx.query<{ q: number; f: number }>(
      `select count(*) filter (where status in ('queued','sending'))::int as q, count(*) filter (where status = 'failed')::int as f from platform.notifications`);
    out.notifications = { queued: n(r.rows[0]?.q), failed: n(r.rows[0]?.f) };
  }
  if (perms.has('documents.read')) {
    out.documents = { pending: n((await tx.query<{ c: number }>(`select count(*)::int as c from docs.documents where is_current and status = 'pending'`)).rows[0]?.c) };
  }
  if (perms.has('acad.read')) {
    const r = await tx.query<{ s: number; u: number }>(
      `select (select count(*)::int from acad.sections) as s,
              (select count(*)::int from acad.offerings o join acad.courses c on c.id = o.course_id
                where (select count(*) from acad.timetable_slots t where t.offering_id = o.id) < (c.lecture_hours + c.tutorial_hours + c.practical_hours)) as u`);
    out.academics = { sections: n(r.rows[0]?.s), unscheduled: n(r.rows[0]?.u) };
  }
  if (perms.has('hr.read')) {
    const r = await tx.query<{ t: number; n: number }>(
      `select count(*) filter (where kind = 'teaching')::int as t, count(*) filter (where kind = 'non_teaching')::int as n from hr.staff where status <> 'resigned'`);
    out.hr = { teaching: n(r.rows[0]?.t), nonTeaching: n(r.rows[0]?.n) };
  }
  if (perms.has('workflow.manage')) {
    out.approvals = { pending: n((await tx.query<{ c: number }>(`select count(*)::int as c from platform.workflow_requests where status = 'pending'`)).rows[0]?.c) };
  }
  return out;
}

export interface DocumentsInsights {
  byStatus: Record<string, number>;
  byType: { label: string; applies_to: string; required: boolean; pending: number; verified: number; rejected: number }[];
  oldestPendingHours: number | null;
  recent: { kind: string; document: string; actor: string | null; created_at: string }[];
}

export async function documentsInsights(tx: Tx): Promise<DocumentsInsights> {
  const status = await tx.query<{ status: string; c: number }>('select status, count(*)::int as c from docs.documents where is_current group by status');
  const byType = await tx.query<DocumentsInsights['byType'][number]>(
    `select t.label, t.applies_to, t.required,
            count(d.id) filter (where d.status = 'pending')::int as pending,
            count(d.id) filter (where d.status = 'verified')::int as verified,
            count(d.id) filter (where d.status = 'rejected')::int as rejected
       from docs.document_types t
       left join docs.documents d on d.type_code = t.code and d.entity_type = t.applies_to and d.is_current
      group by t.id order by t.required desc, t.label`);
  const oldest = await tx.query<{ h: number | null }>(
    `select (extract(epoch from now() - min(created_at)) / 3600)::int as h from docs.documents where is_current and status = 'pending'`);
  const recent = await tx.query<DocumentsInsights['recent'][number]>(
    `select e.kind, d.original_name as document, u.full_name as actor, e.created_at::text
       from docs.document_events e join docs.documents d on d.id = e.document_id left join platform.users u on u.id = e.actor_id
      order by e.id desc limit 8`);
  return { byStatus: Object.fromEntries(status.rows.map((r) => [r.status, n(r.c)])), byType: byType.rows, oldestPendingHours: oldest.rows[0]?.h ?? null, recent: recent.rows };
}

export interface AcademicsInsights {
  counts: { departments: number; programs: number; courses: number; sections: number; offerings: number; periodsScheduled: number };
  unscheduled: { section: string; course: string; faculty: string; required: number; scheduled: number }[];
  sections: { label: string; students: number }[];
}

export async function academicsInsights(tx: Tx): Promise<AcademicsInsights> {
  const c = await tx.query<AcademicsInsights['counts']>(
    `select (select count(*)::int from acad.departments) as departments, (select count(*)::int from acad.programs) as programs,
            (select count(*)::int from acad.courses) as courses, (select count(*)::int from acad.sections) as sections,
            (select count(*)::int from acad.offerings) as offerings, (select count(*)::int from acad.timetable_slots) as "periodsScheduled"`);
  const unscheduled = await tx.query<AcademicsInsights['unscheduled'][number]>(
    `select p.code || ' ' || sec.name || ' (sem ' || sec.semester || ')' as section, c.code as course, u.full_name as faculty,
            (c.lecture_hours + c.tutorial_hours + c.practical_hours) as required,
            (select count(*)::int from acad.timetable_slots t where t.offering_id = o.id) as scheduled
       from acad.offerings o join acad.courses c on c.id = o.course_id join acad.sections sec on sec.id = o.section_id
       join acad.programs p on p.id = sec.program_id join platform.users u on u.id = o.faculty_id
      where (select count(*) from acad.timetable_slots t where t.offering_id = o.id) < (c.lecture_hours + c.tutorial_hours + c.practical_hours)
      order by 1, 2 limit 12`);
  const sections = await tx.query<AcademicsInsights['sections'][number]>(
    `select p.code || ' ' || sec.name || ' (sem ' || sec.semester || ')' as label,
            (select count(*)::int from acad.section_students ss where ss.section_id = sec.id) as students
       from acad.sections sec join acad.programs p on p.id = sec.program_id order by 1 limit 12`);
  return { counts: c.rows[0]!, unscheduled: unscheduled.rows, sections: sections.rows };
}
