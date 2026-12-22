import { campusQueryParams } from "@/lib/campus/db";

/** Every figure the college's own records can answer, read live. Reports use these instead of asking people to type numbers. */
export interface Metrics {
  collegeName: string; depts: number; progs: number; courses: number; labs: number; electives: number; curriculum: number;
  faculty: number; phd: number; staff: number; students: number; attPct: number | null; below75: number; passPct: number | null; avgSgpa: number | null;
  placed: number; projects: number; patents: number; grants: number; pubs: number; committees: number; iqacMeetings: number;
  assets: number; assetsWithProof: number; books: number; scholarships: number; alumni: number; overdueBooks: number; openHostel: number; expiredBus: number;
  voucherDr: number; voucherCr: number; mentoring: number;
}
type Row = Record<keyof Metrics, string | null>;
const n = (v: string | null) => Number(v ?? 0);
const f = (v: string | null) => (v == null ? null : Number(v));

export async function loadMetrics(collegeId: string): Promise<Metrics> {
  const [r] = await campusQueryParams<Row>(
    `select (select name from platform.colleges where id=$1) as "collegeName",
       (select count(*) from acad.departments where college_id=$1)::text depts, (select count(*) from acad.programs where college_id=$1)::text progs, (select count(*) from acad.courses where college_id=$1)::text courses,
       (select count(*) from acad.courses where college_id=$1 and course_type='lab')::text labs, (select count(*) from acad.curriculum_entries where college_id=$1 and is_elective)::text electives, (select count(*) from acad.curriculum_entries where college_id=$1)::text curriculum,
       (select count(*) from hr.staff where college_id=$1 and kind<>'non_teaching' and status<>'resigned')::text faculty,
       (select count(*) from hr.staff where college_id=$1 and kind<>'non_teaching' and status<>'resigned' and qualification ilike '%ph%')::text phd,
       (select count(*) from hr.staff where college_id=$1 and kind='non_teaching' and status<>'resigned')::text staff,
       (select count(*) from sis.students where college_id=$1 and status='active')::text students,
       (select round(100.0*sum(classes_attended)/nullif(sum(classes_held),0),1) from att.course_attendance where college_id=$1)::text "attPct",
       (select count(*) from (select student_id from att.course_attendance where college_id=$1 group by student_id having 100.0*sum(classes_attended)/nullif(sum(classes_held),0)<75) x)::text below75,
       (select round(100.0*count(*) filter (where result ilike 'pass%')/nullif(count(*),0),1) from exam.semester_results where college_id=$1)::text "passPct",
       (select round(avg(sgpa),2) from exam.semester_results where college_id=$1)::text "avgSgpa",
       (select count(*) from placement.applications where college_id=$1 and status='offered')::text placed,
       (select count(*) from campus_ops.research_projects where college_id=$1)::text projects, (select count(*) from campus_ops.patents where college_id=$1)::text patents,
       (select coalesce(sum(amount),0) from campus_ops.grants where college_id=$1)::text grants, (select count(*) from campus_ops.publications where college_id=$1)::text pubs,
       (select count(*) from campus_ops.committees where college_id=$1 and active)::text committees,
       (select count(*) from campus_ops.committee_meetings cm join campus_ops.committees c on c.id=cm.committee_id where cm.college_id=$1 and c.kind='iqac')::text "iqacMeetings",
       (select count(*) from campus_ops.assets where college_id=$1)::text assets, (select count(distinct entity_id) from campus_ops.inventory_proofs where college_id=$1 and entity_type='asset')::text "assetsWithProof",
       (select coalesce(sum(copies),0) from library.books where college_id=$1)::text books, (select count(*) from campus_ops.scholarships where college_id=$1)::text scholarships, (select count(*) from campus_ops.alumni where college_id=$1)::text alumni,
       (select count(*) from library.issues where college_id=$1 and returned_on is null and due_on<current_date)::text "overdueBooks", (select count(*) from hostel.complaints where college_id=$1 and status<>'resolved')::text "openHostel",
       (select count(*) from transport.routes where college_id=$1 and (insurance_expiry<current_date or fitness_expiry<current_date))::text "expiredBus",
       (select coalesce(sum(debit),0) from fin.voucher_entries where college_id=$1)::text "voucherDr", (select coalesce(sum(credit),0) from fin.voucher_entries where college_id=$1)::text "voucherCr",
       (select count(*) from campus_ops.alumni_mentoring where college_id=$1 and status='active')::text mentoring`, [collegeId]);
  return {
    collegeName: r.collegeName ?? "The institution", depts: n(r.depts), progs: n(r.progs), courses: n(r.courses), labs: n(r.labs), electives: n(r.electives), curriculum: n(r.curriculum),
    faculty: n(r.faculty), phd: n(r.phd), staff: n(r.staff), students: n(r.students), attPct: f(r.attPct), below75: n(r.below75), passPct: f(r.passPct), avgSgpa: f(r.avgSgpa),
    placed: n(r.placed), projects: n(r.projects), patents: n(r.patents), grants: n(r.grants), pubs: n(r.pubs), committees: n(r.committees), iqacMeetings: n(r.iqacMeetings),
    assets: n(r.assets), assetsWithProof: n(r.assetsWithProof), books: n(r.books), scholarships: n(r.scholarships), alumni: n(r.alumni), overdueBooks: n(r.overdueBooks), openHostel: n(r.openHostel), expiredBus: n(r.expiredBus),
    voucherDr: n(r.voucherDr), voucherCr: n(r.voucherCr), mentoring: n(r.mentoring),
  };
}
