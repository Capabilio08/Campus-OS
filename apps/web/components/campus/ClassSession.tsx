import Link from "next/link";
import { ArrowLeft, CalendarClock, Clock, DoorOpen, UserCheck } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { istNow, istToday, isoWeekday } from "@/lib/campus/teaching-time";
import { ink, initials } from "./people-shared";
import "./attendance.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const LINE = 75;
const tone = (v: number | null) => (v == null ? "none" : v >= 85 ? "good" : v >= LINE ? "mid" : "bad");
const long = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const clock = (d: Date | null) => (d ? d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) : null);

type Show = "absent" | "present" | "all";

/**
 * One class on one day, as a full picture: who teaches it, when it starts, whether attendance was taken and by whom,
 * who is present and who is absent, and how the class has been doing. Used by both Attendance and the Academics timetable.
 */
export async function ClassSessionDetail({ collegeId, offeringId, date, period, backHref, showHref, show }: { collegeId: string; offeringId: string; date: string; period: number; backHref: string; showHref: (s: Show) => string; show?: string }) {
  const [info] = await q<{ code: string; title: string; kind: string; credits: number | null; program: string; semester: number; section: string; section_id: string; academic_year_id: string; course_id: string; department: string | null; room: string | null; teacher: string | null; teacher_id: string | null; teacher_staff: string | null; owner: string | null; covered: boolean; label: string | null; starts: string | null; ends: string | null }>(
    `select c.code, c.title, c.course_type kind, c.credits::float8 credits, pr.name program, s.semester, s.name section, s.id section_id, s.academic_year_id, c.id course_id, d.name department, t.room,
            (select u.full_name from platform.users u where u.id = coalesce(sb.substitute_faculty_id, t.faculty_id, o.faculty_id)) teacher, coalesce(sb.substitute_faculty_id, t.faculty_id, o.faculty_id) teacher_id,
            (select h.id from hr.staff h where h.college_id=$1 and h.user_id = coalesce(sb.substitute_faculty_id, t.faculty_id, o.faculty_id) limit 1) teacher_staff,
            (select u.full_name from platform.users u where u.id = coalesce(t.faculty_id, o.faculty_id)) owner, (sb.id is not null) covered, pd.label, to_char(pd.starts_at,'HH24:MI') starts, to_char(pd.ends_at,'HH24:MI') ends
       from acad.offerings o join acad.courses c on c.id=o.course_id join acad.sections s on s.id=o.section_id join acad.programs pr on pr.id=s.program_id left join acad.departments d on d.id=pr.department_id
       left join acad.timetable_slots t on t.offering_id=o.id and t.period=$3 and t.weekday=$4 left join acad.periods pd on pd.college_id=o.college_id and pd.period=$3
       left join acad.substitutions sb on sb.offering_id=o.id and sb.on_date=$5::date and sb.period=$3 where o.id=$2 and o.college_id=$1 limit 1`, [collegeId, offeringId, period, isoWeekday(date), date]);
  if (!info) return <div className="al-empty"><b>Class not found</b><p><Link href={backHref}>Go back</Link></p></div>;

  const [ses] = await q<{ id: string; taken_at: Date | null; by: string | null }>("select s.id, s.taken_at, (select u.full_name from platform.users u where u.id=s.taken_by) by from att.sessions s where s.offering_id=$1 and s.held_on=$2::date and s.period=$3", [offeringId, date, period]);
  const roster = await q<{ id: string; name: string; roll: string | null; present: boolean | null; pct: number | null; held: number }>(
    `select st.id, st.full_name name, coalesce(st.roll_no, st.admission_no) roll, m.present, case when a.classes_held > 0 then round(100.0*a.classes_attended/a.classes_held,1)::float8 end pct, coalesce(a.classes_held,0)::int held
       from acad.section_students x join sis.students st on st.id=x.student_id left join att.marks m on m.session_id=$4 and m.student_id=st.id
       left join att.course_attendance a on a.student_id=st.id and a.course_id=$2 and a.academic_year_id=$3 where x.college_id=$1 and x.section_id=$5 order by st.full_name`, [collegeId, info.course_id, info.academic_year_id, ses?.id ?? null, info.section_id]);
  const history = await q<{ held_on: string; period: number; present: number; total: number }>(
    "select to_char(s.held_on,'YYYY-MM-DD') held_on, s.period, count(*) filter (where m.present)::int present, count(*)::int total from att.sessions s join att.marks m on m.session_id=s.id where s.offering_id=$1 group by s.id order by s.held_on desc, s.period desc limit 6", [offeringId]);

  const today = istToday(), now = istNow();
  const state = ses ? "taken" : date > today ? "upcoming" : date < today ? "missed" : info.ends && info.ends < now ? "missed" : info.starts && info.starts <= now ? "now" : "upcoming";
  const present = roster.filter((r) => r.present === true), absent = roster.filter((r) => r.present === false);
  const pctToday = ses && roster.length ? Math.round((100 * present.length) / roster.length) : null;
  const view: Show = show === "present" || show === "all" ? show : ses && absent.length > 0 ? "absent" : "all";
  const shown = view === "absent" ? absent : view === "present" ? present : roster;
  const minsLate = ses?.taken_at && info.starts ? Math.round((ses.taken_at.getTime() - Date.parse(`${date}T${info.starts}:00+05:30`)) / 60_000) : null;
  const timing = minsLate == null ? "" : minsLate <= 0 ? ", on time" : `, ${minsLate} min after start`;
  const takenNote = ses ? `${ses.by ?? "A teacher"}${timing}` : state === "missed" ? "The teacher has not submitted it" : "Opens when the class starts";
  const LABEL = { taken: "Attendance taken", missed: "Attendance not taken", now: "Happening now", upcoming: "Not started yet" }[state];

  return (
    <div className="flex flex-col gap-5">
      <Link href={backHref} className="at-back"><ArrowLeft size={15} aria-hidden /> Back to the timetable</Link>
      <section className="at-cs" data-s={state}>
        <div><small className="at-badge" data-s={state}>{LABEL}</small><h2>{info.code} · {info.title}</h2><p>{info.program} · Semester {info.semester} · Section {info.section}{info.department ? ` · ${info.department}` : ""}</p><p className="at-when">{long(date)}</p></div>
        {pctToday != null && <div className="at-ring" data-tone={tone(pctToday)} style={{ width: 120, height: 120, background: `conic-gradient(var(--rc) ${pctToday * 3.6}deg, #eee9df 0)` }}><div><b>{pctToday}%</b><small>present</small></div></div>}
      </section>

      <div className="at-facts">
        <div><CalendarClock size={16} aria-hidden /><small>When</small><b>{info.starts ? `${info.starts} to ${info.ends}` : "Time not set"}</b><em>{info.label ?? `Period ${period}`}</em></div>
        <div><UserCheck size={16} aria-hidden /><small>Taken by</small><b>{info.teacher_staff ? <Link href={`/org/campus/faculty/${info.teacher_staff}`}>{info.teacher ?? "No teacher"}</Link> : info.teacher ?? "No teacher"}</b><em>{info.covered ? `Covering for ${info.owner ?? "the regular teacher"}` : "Regular teacher"}</em></div>
        <div><DoorOpen size={16} aria-hidden /><small>Room</small><b>{info.room ?? "Not set"}</b><em>{info.kind === "lab" ? "Lab" : "Classroom"}{info.credits ? ` · ${info.credits} credits` : ""}</em></div>
        <div><Clock size={16} aria-hidden /><small>Attendance</small><b>{ses?.taken_at ? `Taken at ${clock(ses.taken_at)}` : state === "missed" ? "Not taken" : "Not yet"}</b><em>{takenNote}</em></div>
      </div>

      <div className="at-two">
        <section className="at-panel">
          <div className="at-head"><h2>Students</h2><small>{roster.length} in the class{ses ? `: ${present.length} present, ${absent.length} absent` : ""}</small></div>
          {ses && <div className="at-seg tall" role="img" aria-label="Present and absent"><i data-k="p" style={{ flex: present.length }} /><i data-k="a" style={{ flex: absent.length }} /></div>}
          <div className="at-chips">{(ses ? ([["absent", `Absent ${absent.length}`], ["present", `Present ${present.length}`], ["all", `Everyone ${roster.length}`]] as const) : ([["all", `Everyone ${roster.length}`]] as const)).map(([k, l]) => <Link key={k} href={showHref(k)} data-on={view === k} className="at-chip">{l}</Link>)}</div>
          {shown.length === 0 ? <p className="at-note">{view === "absent" ? "Nobody was absent." : "No students."}</p> : (
            <ul className="at-roster">{shown.map((r) => (
              <li key={r.id}><i style={{ background: ink(r.name) }} aria-hidden>{initials(r.name)}</i><Link href={`/org/campus/students/${r.id}`}><b>{r.name}</b><small>{r.roll ?? "—"}</small></Link>
                {ses && <span className="at-mark" data-p={r.present === true}>{r.present === true ? "Present" : r.present === false ? "Absent" : "—"}</span>}
                <span className="at-subj" title={`Attendance in ${info.code} so far`}><u data-tone={tone(r.pct)} style={{ width: `${r.pct ?? 0}%` }} /><b>{r.pct == null ? "—" : `${r.pct}%`}</b></span></li>))}</ul>)}
          <p className="at-legend">The bar on the right is each student&apos;s attendance in {info.code} over the whole semester.</p>
        </section>
        <aside className="at-panel"><div className="at-head"><h2>Recent classes</h2></div>
          {history.length === 0 ? <p className="at-note">No attendance has been taken for this class yet.</p> : <ul className="at-hist">{history.map((h) => { const p = Math.round((100 * h.present) / h.total); return (
            <li key={`${h.held_on}-${h.period}`}><span>{new Date(`${h.held_on}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}<small>Period {h.period}</small></span><div className="at-track"><i data-tone={tone(p)} style={{ width: `${p}%` }} /></div><b>{h.present}/{h.total}</b></li>); })}</ul>}
          <Link href={`/org/campus/academics/classes/${info.section_id}`} className="at-more">Open the whole class</Link></aside>
      </div>
    </div>
  );
}
