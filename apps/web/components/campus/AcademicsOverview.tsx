import Link from "next/link";
import { AlertTriangle, ArrowRight, BookOpenCheck, CalendarDays, CheckCircle2, GraduationCap, Users } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { ink } from "./people-shared";
import "./academics.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const f = (v: number | null, suffix = "") => (v == null ? "—" : `${v}${suffix}`);
const short = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
type Tone = "good" | "mid" | "bad" | "none";
const tone = (v: number | null, good: number, ok: number): Tone => (v == null ? "none" : v >= good ? "good" : v >= ok ? "mid" : "bad");

export interface DeptHealth { id: string; code: string; name: string; students: number; staff: number; programs: number; courses: number; attendance: number | null; pass: number | null; sgpa: number | null; hod: string | null }
/** One query for how every department is doing: people, attendance, results. Shared by the overview and the departments page. */
export const departmentHealth = (collegeId: string) => q<DeptHealth>(
  `select d.id, d.code, d.name,
          (select count(*)::int from sis.students s join acad.programs p on p.id=s.program_id where s.college_id=$1 and s.status='active' and p.department_id=d.id) students,
          (select count(*)::int from hr.staff h where h.college_id=$1 and h.department_id=d.id and h.status<>'resigned') staff,
          (select count(*)::int from acad.programs p where p.college_id=$1 and p.department_id=d.id) programs,
          (select count(*)::int from acad.courses c where c.college_id=$1 and c.department_id=d.id) courses,
          (select round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1)::float8 from att.course_attendance a join sis.students s on s.id=a.student_id join acad.programs p on p.id=s.program_id where a.college_id=$1 and p.department_id=d.id) attendance,
          (select round(100.0*count(*) filter (where r.status='pass')/nullif(count(*) filter (where r.status in ('pass','fail')),0),1)::float8 from exam.course_results r join sis.students s on s.id=r.student_id join acad.programs p on p.id=s.program_id where r.college_id=$1 and p.department_id=d.id) pass,
          (select round(avg(r.sgpa),2)::float8 from exam.semester_results r join sis.students s on s.id=r.student_id join acad.programs p on p.id=s.program_id where p.department_id=d.id and s.college_id=$1) sgpa,
          (select u.full_name from hr.staff h join platform.users u on u.id=h.user_id where h.college_id=$1 and h.department_id=d.id and h.status<>'resigned' and h.designation ilike any (array['%head%','%hod%']) order by h.joined_on limit 1) hod
     from acad.departments d where d.college_id=$1 order by d.name`, [collegeId]);

export function Meter({ label, v, good, ok, suffix = "%" }: { label: string; v: number | null; good: number; ok: number; suffix?: string }) {
  return <div className="ac-meter"><span>{label}<b>{f(v, suffix)}</b></span><i data-tone={tone(v, good, ok)}><u style={{ width: `${Math.min(100, v ?? 0)}%` }} /></i></div>;
}

export async function AcademicsOverview({ collegeId }: { collegeId: string }) {
  const [depts, [year], [kpi], [gaps], exams, sems] = await Promise.all([
    departmentHealth(collegeId),
    q<{ label: string; starts_on: Date; ends_on: Date; pct: number }>("select label, starts_on, ends_on, greatest(0, least(100, round(100 * extract(epoch from now() - starts_on::timestamptz) / extract(epoch from ends_on::timestamptz - starts_on::timestamptz))))::int pct from acad.academic_years where college_id=$1 order by starts_on desc limit 1", [collegeId]),
    q<{ students: number; courses: number; sections: number; today_taken: number; today_total: number }>(
      `select (select count(*)::int from sis.students where college_id=$1 and status='active') students, (select count(*)::int from acad.courses where college_id=$1) courses, (select count(*)::int from acad.sections where college_id=$1) sections,
              (select count(*)::int from acad.timetable_slots t where t.college_id=$1 and t.weekday=extract(isodow from (now() at time zone 'Asia/Kolkata')::date)::int and exists (select 1 from att.sessions s where s.offering_id=t.offering_id and s.held_on=(now() at time zone 'Asia/Kolkata')::date and s.period=t.period)) today_taken,
              (select count(*)::int from acad.timetable_slots t where t.college_id=$1 and t.weekday=extract(isodow from (now() at time zone 'Asia/Kolkata')::date)::int) today_total`, [collegeId]),
    q<{ no_mid: number; no_staff: number; empty_sections: number; thin_prog: number }>(
      `select (select count(distinct o.course_id)::int from acad.offerings o join acad.courses c on c.id=o.course_id join acad.sections s on s.id=o.section_id where o.college_id=$1 and c.course_type<>'lab' and not exists (select 1 from exam.schedule e where e.course_id=o.course_id and e.program_id=s.program_id and e.semester=s.semester and e.exam_type in ('mid_1','mid_2'))) no_mid,
              (select count(*)::int from acad.offerings where college_id=$1 and faculty_id is null) no_staff,
              (select count(*)::int from acad.sections s where s.college_id=$1 and not exists (select 1 from acad.section_students x where x.section_id=s.id)) empty_sections,
              (select count(*)::int from acad.programs p where p.college_id=$1 and not exists (select 1 from acad.curriculum_entries e where e.program_id=p.id)) thin_prog`, [collegeId]),
    q<{ exam_on: Date; code: string; title: string; program: string; session: string | null; exam_type: string | null }>(
      `select e.exam_on, c.code, c.title, p.name program, e.session, e.exam_type from exam.schedule e join acad.courses c on c.id=e.course_id join acad.programs p on p.id=e.program_id where e.college_id=$1 and e.exam_on >= current_date order by e.exam_on, c.code limit 40`, [collegeId]),
    q<{ semester: number; label: string | null; starts_on: Date; ends_on: Date }>("select semester, min(branch) label, min(starts_on) starts_on, max(ends_on) ends_on from public.academic_calendar where institution_id=(select institution_id from platform.colleges where id=$1) and ends_on >= current_date group by semester order by min(starts_on) limit 3", [collegeId]).catch(() => []),
  ]);

  const yearPct = year ? year.pct : null;
  const wavg = (pick: (d: DeptHealth) => number | null) => { const xs = depts.filter((d) => pick(d) != null && d.students > 0); const w = xs.reduce((a, d) => a + d.students, 0); return w ? Math.round((10 * xs.reduce((a, d) => a + (pick(d) as number) * d.students, 0)) / w) / 10 : null; };
  const att = wavg((d) => d.attendance), pass = wavg((d) => d.pass);
  const flags = [
    ...depts.filter((d) => d.attendance != null && d.attendance < 75).map((d) => ({ href: `/org/campus/attendance?v=programs`, text: `${d.name}: attendance is ${d.attendance}%, below 75%` })),
    ...depts.filter((d) => d.pass != null && d.pass < 80).map((d) => ({ href: `/org/campus/results`, text: `${d.name}: only ${d.pass}% pass in results` })),
    ...depts.filter((d) => d.staff > 0 && d.students / d.staff > 30).map((d) => ({ href: `/org/campus/faculty`, text: `${d.name}: ${Math.round(d.students / d.staff)} students per staff member` })),
    ...(gaps.no_mid ? [{ href: "/org/campus/academics?v=exams", text: `${gaps.no_mid} course${gaps.no_mid === 1 ? " has" : "s have"} no Mid exam scheduled, so teachers cannot enter marks` }] : []),
    ...(gaps.no_staff ? [{ href: "/org/campus/academics?v=timetable", text: `${gaps.no_staff} class${gaps.no_staff === 1 ? " has" : "es have"} no teacher assigned` }] : []),
    ...(gaps.empty_sections ? [{ href: "/org/campus/academics?v=sections", text: `${gaps.empty_sections} class${gaps.empty_sections === 1 ? " has" : "es have"} no students` }] : []),
    ...(gaps.thin_prog ? [{ href: "/org/campus/academics?v=curriculum", text: `${gaps.thin_prog} programme${gaps.thin_prog === 1 ? " has" : "s have"} no curriculum` }] : []),
  ];
  const byDay = [...Map.groupBy(exams, (e) => e.exam_on.toISOString().slice(0, 10))].slice(0, 6);

  return (
    <div className="flex flex-col gap-5">
      <section className="ac-hero">
        <div><small>Academic year</small><b className="big">{year ? year.label : "Not set"}</b>
          {year && <p>{short(year.starts_on)} to {short(year.ends_on)} · {yearPct}% of the year is behind us</p>}
          {yearPct != null && <i className="ac-year"><u style={{ width: `${yearPct}%` }} /></i>}
          {sems.length > 0 && <div className="ac-sems">{sems.map((s) => <span key={s.semester}>Sem {s.semester}: {short(s.starts_on)} to {short(s.ends_on)}</span>)}</div>}</div>
        <div className="ac-kpis">
          <div><Users size={17} aria-hidden /><b>{kpi.students.toLocaleString("en-IN")}</b><small>active students</small></div>
          <div><BookOpenCheck size={17} aria-hidden /><b>{kpi.courses}</b><small>courses in {kpi.sections} classes</small></div>
          <div><GraduationCap size={17} aria-hidden /><b>{f(pass, "%")}</b><small>pass rate</small></div>
          <div><CalendarDays size={17} aria-hidden /><b>{kpi.today_total ? `${kpi.today_taken}/${kpi.today_total}` : "—"}</b><small>classes taken today</small></div>
        </div>
      </section>

      <section className="ac-panel"><div className="ac-head"><h2>How each department is doing</h2><small>Attendance across the college is {f(att, "%")}</small></div>
        <div className="ac-matrix" role="table" aria-label="Department health">
          <div role="row" className="ac-row hd"><span>Department</span><span>Students</span><span>Per staff</span><span>Attendance</span><span>Pass</span><span>SGPA</span></div>
          {depts.map((d) => (
            <Link key={d.id} role="row" href={`/org/campus/academics?v=programs&dept=${d.id}`} className="ac-row">
              <span className="ac-dn"><i style={{ background: ink(d.name) }} aria-hidden>{d.code.slice(0, 3)}</i><b>{d.name}</b></span>
              <span>{d.students.toLocaleString("en-IN")}</span><span>{d.staff ? Math.round(d.students / d.staff) : "—"}</span>
              <span className="ac-cell" data-tone={tone(d.attendance, 85, 75)}>{f(d.attendance, "%")}</span><span className="ac-cell" data-tone={tone(d.pass, 90, 80)}>{f(d.pass, "%")}</span><span className="ac-cell" data-tone={d.sgpa == null ? "none" : d.sgpa >= 7.5 ? "good" : d.sgpa >= 6.5 ? "mid" : "bad"}>{f(d.sgpa)}</span>
            </Link>))}
        </div></section>

      <div className="ac-two">
        <section className="ac-panel"><div className="ac-head"><h2>Needs attention</h2><small>{flags.length ? `${flags.length} thing${flags.length === 1 ? "" : "s"}` : "all clear"}</small></div>
          {flags.length === 0 ? <p className="ac-ok"><CheckCircle2 size={18} aria-hidden /> Staffing, schedules, curriculum and results are all in order.</p> : <ul className="ac-flags">{flags.map((x, i) => <li key={i}><Link href={x.href}><AlertTriangle size={15} aria-hidden /><span>{x.text}</span><ArrowRight size={14} aria-hidden /></Link></li>)}</ul>}</section>
        <section className="ac-panel"><div className="ac-head"><h2>Exams ahead</h2><Link href="/org/campus/academics?v=exams">Schedule</Link></div>
          {byDay.length === 0 ? <p className="ac-note">No exam is scheduled. Add the Mid and lab exams so teachers can enter marks.</p> : <ol className="ac-days">{byDay.map(([d, es]) => <li key={d}><span className="ac-date"><b>{new Date(`${d}T00:00:00Z`).getUTCDate()}</b><small>{new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })}</small></span><span><b>{es.length} exam{es.length === 1 ? "" : "s"}</b><small>{es.slice(0, 3).map((e) => e.code).join(", ")}{es.length > 3 ? ` +${es.length - 3}` : ""}{es[0].session ? ` · ${es[0].session}` : ""}</small></span></li>)}</ol>}</section>
      </div>

      <nav className="ac-links" aria-label="Academics">{[["departments", "Departments"], ["programs", "Programmes"], ["courses", "Courses"], ["curriculum", "Curriculum"], ["sections", "Classes"], ["timetable", "Timetable"], ["exams", "Exams"], ["calendar", "Calendar"]].map(([k, l]) => <Link key={k} href={`/org/campus/academics?v=${k}`}>{l}<ArrowRight size={14} aria-hidden /></Link>)}</nav>
    </div>
  );
}
