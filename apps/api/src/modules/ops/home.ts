import type { Tx } from '../../platform/tenant-tx';

export interface HomeProfile { fullName: string; designation: string | null; department: string | null; departmentCode: string | null; students: number; staff: number; paymentsToday: number; openComplaints: number }

/** Who is signed in, and the handful of college-wide numbers the home screen opens with. */
export async function homeProfile(tx: Tx, userId: string): Promise<HomeProfile> {
  const me = (await tx.query<{ full_name: string; designation: string | null; department: string | null; department_code: string | null }>(
    `select u.full_name, s.designation, d.name as department, d.code as department_code from platform.users u
       left join hr.staff s on s.user_id = u.id left join acad.departments d on d.id = s.department_id where u.id = $1`, [userId])).rows[0];
  const n = (await tx.query<{ students: number; staff: number; payments: number; complaints: number }>(
    `select (select count(*)::int from sis.students where status = 'active') as students, (select count(*)::int from hr.staff where status <> 'resigned') as staff,
            (select coalesce(sum(amount), 0)::float8 from fin.payments where status = 'settled' and (paid_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date) as payments,
            (select count(*)::int from hostel.complaints where status = 'open') as complaints`)).rows[0]!;
  return {
    fullName: me?.full_name ?? 'there', designation: me?.designation ?? null, department: me?.department ?? null, departmentCode: me?.department_code ?? null,
    students: n.students, staff: n.staff, paymentsToday: n.payments, openComplaints: n.complaints,
  };
}

export interface FeedItem { at: string; kind: 'attendance' | 'marks' | 'payment' | 'complaint'; title: string; detail: string; href: string }

/**
 * The latest things that happened, limited to what concerns the viewer: a teacher sees their own classes and sheets,
 * a head of department their department's, and management the whole college.
 */
export async function homeFeed(tx: Tx, userId: string, f: { scope: 'all' | 'department' | 'mine'; payments: boolean; complaints: boolean }): Promise<FeedItem[]> {
  const who = `and $1::uuid is not null ${f.scope === 'all' ? '' : f.scope === 'mine' ? 'and o.faculty_id = $1' : `and o.section_id = any(coalesce((select platform.scope_section_ids()), '{}'::uuid[]))`}`;
  const att = (await tx.query<{ at: string; faculty: string; course: string; present: number; total: number; offering_id: string; period: number; held_on: string }>(
    `select s.taken_at::text as at, u.full_name as faculty, c.code as course, s.offering_id, s.period::int, s.held_on::text,
            (select count(*) filter (where m.present)::int from att.marks m where m.session_id = s.id) as present, (select count(*)::int from att.marks m where m.session_id = s.id) as total
       from att.sessions s join acad.offerings o on o.id = s.offering_id join acad.courses c on c.id = o.course_id join platform.users u on u.id = o.faculty_id
      where s.taken_at > now() - interval '3 days' ${who} order by s.taken_at desc limit 8`, [userId])).rows;
  const marks = (await tx.query<{ at: string; status: string; faculty: string; course: string; offering_id: string }>(
    `select ms.updated_at::text as at, ms.status, u.full_name as faculty, c.code as course, ms.offering_id from exam.mark_sheets ms join acad.offerings o on o.id = ms.offering_id
       join acad.courses c on c.id = o.course_id join platform.users u on u.id = o.faculty_id
      where ms.status <> 'draft' and ms.updated_at > now() - interval '14 days' ${who} order by ms.updated_at desc limit 6`, [userId])).rows;
  const pay = f.payments ? (await tx.query<{ at: string; amount: number; name: string; method: string }>(
    `select p.paid_at::text as at, p.amount::float8, s.full_name as name, p.method from fin.payments p join sis.students s on s.id = p.student_id where p.status = 'settled' order by p.paid_at desc limit 4`)).rows : [];
  const com = f.complaints ? (await tx.query<{ at: string; body: string; category: string }>(`select created_at::text as at, body, category from hostel.complaints where status = 'open' order by created_at desc limit 3`)).rows : [];
  const items: FeedItem[] = [
    ...att.map((a) => ({ at: a.at, kind: 'attendance' as const, title: `${a.faculty} took ${a.course}`, detail: `${a.total ? Math.round((a.present / a.total) * 1000) / 10 : 0}% present (${a.present}/${a.total})`, href: `/app/attendance/class?offeringId=${a.offering_id}&period=${a.period}&date=${a.held_on}` })),
    ...marks.map((m) => ({ at: m.at, kind: 'marks' as const, title: `${m.course} marks ${m.status === 'submitted' ? 'submitted' : m.status === 'approved' ? 'approved' : 'sent back'}`, detail: m.faculty, href: `/app/exams/marks/sheet?offeringId=${m.offering_id}` })),
    ...pay.map((p) => ({ at: p.at, kind: 'payment' as const, title: `₹${Math.round(p.amount).toLocaleString('en-IN')} received from ${p.name}`, detail: p.method, href: '/app/payments/transactions' })),
    ...com.map((c) => ({ at: c.at, kind: 'complaint' as const, title: `Hostel ${c.category} complaint`, detail: c.body, href: '/app/hostel/complaints' })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
}
