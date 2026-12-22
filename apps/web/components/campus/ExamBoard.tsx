import Link from "next/link";
import { CalendarClock, ChevronLeft, ChevronRight, Clock, MapPin, UserCheck, Users } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { ink } from "./people-shared";
import { DeleteExamButton } from "./AcademicsEditors";
import "./exam-board.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const shift = (m: string, by: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };
const long = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const WINDOW = { FN: ["09:30", "12:30"], AN: ["14:00", "17:00"] } as const;
const SHORT_LIMIT = 75;

export interface Exam { id: string; iso: string; session: "FN" | "AN"; exam_type: string | null; code: string; title: string; program: string; semester: number; section: string | null; room: string | null; invigilator: string | null; invigilator_staff: string | null; writers: number; starts_at: string | null; ends_at: string | null }
export interface BoardRange { start: string; end: string; label: string; tone: number }
export interface BoardParams { month?: string; day?: string; exam?: string; all?: string }

export const examsQuery = (where: string) => `select e.id, to_char(e.exam_on,'YYYY-MM-DD') iso, e.session, e.exam_type, c.code, c.title, p.name program, e.semester, sec.name section, e.room,
    coalesce(e.invigilator_name, u.full_name) invigilator, (select h.id from hr.staff h where h.college_id=e.college_id and h.user_id=e.invigilator_user_id limit 1) invigilator_staff, e.starts_at, e.ends_at,
    (select count(distinct x.student_id)::int from acad.sections s join acad.section_students x on x.section_id=s.id where s.program_id=e.program_id and s.semester=e.semester and (e.section_id is null or s.id=e.section_id)) writers
  from exam.schedule e join acad.courses c on c.id=e.course_id join acad.programs p on p.id=e.program_id left join acad.sections sec on sec.id=e.section_id left join platform.users u on u.id=e.invigilator_user_id
  where e.college_id=$1 and ${where} order by e.exam_on, e.session, c.code`;

/** A month board you can click through: day, then exam, then who is writing it. Used for both the academic calendar and exam scheduling. */
export async function ExamBoard({ collegeId, base, sp, ranges = [], canEdit }: { collegeId: string; base: string; sp: BoardParams; ranges?: BoardRange[]; canEdit: boolean }) {
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : new Date().toISOString().slice(0, 7);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : null;
  const url = (o: BoardParams) => { const m = { month, ...o }; return `${base}${base.includes("?") ? "&" : "?"}${Object.entries(m).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("&")}`; };
  const exams = await q<Exam>(examsQuery("e.exam_on >= $2::date and e.exam_on < ($2::date + interval '1 month')"), [collegeId, `${month}-01`]);
  const picked = /^[0-9a-f-]{36}$/i.test(sp.exam ?? "") ? (exams.find((e) => e.id === sp.exam) ?? (await q<Exam>(examsQuery("e.id=$2"), [collegeId, sp.exam]))[0]) : undefined;

  const first = new Date(`${month}-01T00:00:00Z`), lead = (first.getUTCDay() + 6) % 7, count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  const byDay = Map.groupBy(exams, (e) => e.iso);
  const today = new Date().toISOString().slice(0, 10);
  const agendaDay = picked?.iso ?? day;
  const agenda = agendaDay ? (byDay.get(agendaDay) ?? []) : [];
  const upcoming = exams.filter((e) => e.iso >= today).slice(0, 6);

  return (
    <div className="eb">
      <section className="eb-cal" aria-label="Month calendar">
        <header><h3>{first.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</h3>
          <nav><Link href={url({ month: shift(month, -1) })} aria-label="Previous month"><ChevronLeft size={18} /></Link><Link href={url({ month: new Date().toISOString().slice(0, 7), day: today })} className="t">Today</Link><Link href={url({ month: shift(month, 1) })} aria-label="Next month"><ChevronRight size={18} /></Link></nav></header>
        <div className="eb-key"><i className="fn" /> Forenoon <i className="an" /> Afternoon <i className="lab" /> Lab or internal{ranges.length > 0 && <><i className="rg" /> Semester running</>}</div>
        <div className="eb-grid">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <b key={d} className="dow">{d}</b>)}
          {cells.map((d, i) => {
            if (!d) return <span key={i} className="eb-empty" />;
            const list = byDay.get(d) ?? [], cover = ranges.filter((r) => r.start <= d && d <= r.end).slice(0, 3);
            const marks = ranges.filter((r) => r.start === d || r.end === d);
            return (
              <Link key={d} href={url({ day: d })} className="eb-day" data-today={d === today} data-sel={agendaDay === d} data-has={list.length > 0}>
                {cover.length > 0 && <span className="eb-cov">{cover.map((r, k) => <i key={k} style={{ background: `hsl(${(r.tone * 47) % 360} 70% 62%)` }} />)}</span>}
                <span className="n">{Number(d.slice(8))}</span>
                {list.length > 0 && <span className="eb-chips">{list.slice(0, 2).map((e) => <em key={e.id} className={e.exam_type?.startsWith("lab") || e.exam_type === "lab_internal" ? "lab" : e.session.toLowerCase()}>{e.code}</em>)}{list.length > 2 && <small>+{list.length - 2} more</small>}</span>}
                {marks.length > 0 && <span className="eb-mark">{marks[0].start === d ? "Starts" : "Ends"}: {marks[0].label.split(",").pop()?.trim()}</span>}
              </Link>);
          })}
        </div>
      </section>

      <aside className="eb-side">
        {picked ? <ExamDetail exam={picked} collegeId={collegeId} all={sp.all === "1"} back={url({ day: picked.iso })} allHref={url({ exam: picked.id, all: "1" })} canEdit={canEdit} />
          : agendaDay ? (
            <div className="eb-agenda"><p className="eb-eyebrow">{long(agendaDay)}</p><h3>{agenda.length ? `${agenda.length} exam${agenda.length === 1 ? "" : "s"}` : "No exams this day"}</h3>
              {agenda.map((e) => <ExamRow key={e.id} e={e} href={url({ exam: e.id, day: e.iso })} />)}</div>
          ) : (
            <div className="eb-agenda"><p className="eb-eyebrow">Coming up</p><h3>{upcoming.length ? "Next exams this month" : "Pick a day"}</h3>
              {upcoming.length === 0 && <p className="eb-hint">Choose any day on the calendar to see its exams. Click an exam to see where it is held, who invigilates and who is writing it.</p>}
              {upcoming.map((e) => <ExamRow key={e.id} e={e} href={url({ exam: e.id, day: e.iso })} showDate />)}</div>)}
      </aside>
    </div>
  );
}

function ExamRow({ e, href, showDate }: { e: Exam; href: string; showDate?: boolean }) {
  const [s, en] = [e.starts_at ?? WINDOW[e.session][0], e.ends_at ?? WINDOW[e.session][1]];
  return (
    <Link href={href} className="eb-row" data-s={e.exam_type?.startsWith("lab") ? "lab" : e.session.toLowerCase()}>
      <span className="eb-t">{showDate && <b>{e.iso.slice(8)}/{e.iso.slice(5, 7)}</b>}<small>{s}</small><small>{en}</small></span>
      <span className="eb-b"><b>{e.code} · {e.title}</b><small>{e.program} · Sem {e.semester}{e.section ? ` ${e.section}` : ""}</small><em><MapPin size={12} aria-hidden /> {e.room ?? "Hall not set"} <UserCheck size={12} aria-hidden /> {e.invigilator ?? "No invigilator"} <Users size={12} aria-hidden /> {e.writers}</em></span>
    </Link>
  );
}

export async function ExamDetail({ exam: e, collegeId, all, back, allHref, canEdit }: { exam: Exam; collegeId: string; all: boolean; back: string; allHref: string; canEdit: boolean }) {
  const [info] = await q<{ course_id: string; academic_year_id: string | null; notes: string | null; credits: number | null; kind: string; notified: boolean }>(
    "select e.course_id, (select s.academic_year_id from acad.sections s where s.program_id=e.program_id and s.semester=e.semester limit 1) academic_year_id, e.notes, c.credits::float8 credits, c.course_type kind, e.notified_at is not null notified from exam.schedule e join acad.courses c on c.id=e.course_id where e.id=$1 and e.college_id=$2", [e.id, collegeId]);
  const writers = await q<{ id: string; name: string; roll: string | null; section: string; pct: number | null }>(
    `select st.id, st.full_name name, coalesce(st.roll_no, st.admission_no) roll, s.name section,
            (select round(100.0*a.classes_attended/nullif(a.classes_held,0),1)::float8 from att.course_attendance a where a.student_id=st.id and a.course_id=$3 and a.academic_year_id=s.academic_year_id) pct
       from exam.schedule e join acad.sections s on s.program_id=e.program_id and s.semester=e.semester and (e.section_id is null or s.id=e.section_id)
       join acad.section_students x on x.section_id=s.id join sis.students st on st.id=x.student_id where e.id=$1 and e.college_id=$2 order by s.name, st.full_name`, [e.id, collegeId, info?.course_id]);
  const sections = [...Map.groupBy(writers, (w) => w.section)], short = writers.filter((w) => w.pct != null && w.pct < SHORT_LIMIT);
  const shown = all ? writers : writers.slice(0, 12);
  const [s, en] = [e.starts_at ?? WINDOW[e.session][0], e.ends_at ?? WINDOW[e.session][1]];
  return (
    <div className="eb-detail" data-s={e.exam_type?.startsWith("lab") ? "lab" : e.session.toLowerCase()}>
      <div className="eb-dhead"><Link href={back} className="eb-back"><ChevronLeft size={15} aria-hidden /> {long(e.iso).split(",")[0]}</Link>{canEdit && <DeleteExamButton id={e.id} />}</div>
      <p className="eb-eyebrow">{pretty(e.exam_type ?? "semester_final")} · {e.session === "FN" ? "Forenoon" : "Afternoon"}</p><h3>{e.code} · {e.title}</h3><p className="eb-hint">{e.program} · Semester {e.semester}{e.section ? ` · Section ${e.section}` : ""}</p>
      <dl className="eb-facts">
        <div><dt><CalendarClock size={14} aria-hidden /> When</dt><dd>{long(e.iso)}<small><Clock size={11} aria-hidden /> {s} to {en}</small></dd></div>
        <div><dt><MapPin size={14} aria-hidden /> Where</dt><dd>{e.room ?? "Hall not set"}</dd></div>
        <div><dt><UserCheck size={14} aria-hidden /> Invigilator</dt><dd>{e.invigilator ? (e.invigilator_staff ? <Link href={`/org/campus/faculty/${e.invigilator_staff}`} className="u">{e.invigilator}</Link> : e.invigilator) : <span className="warn">Not assigned yet</span>}{info?.notified && <small>Duty notified</small>}</dd></div>
        <div><dt><Users size={14} aria-hidden /> Writing</dt><dd>{writers.length} students{sections.length > 1 ? ` in ${sections.length} sections` : ""}{short.length > 0 && <small className="warn">{short.length} short of {SHORT_LIMIT}% attendance</small>}</dd></div>
      </dl>
      {info?.notes && <p className="eb-note">{info.notes}</p>}
      <h4>Students writing</h4>
      {writers.length === 0 ? <p className="eb-hint">No student is placed in a class for this programme and semester.</p> : (
        <>
          {sections.length > 1 && <p className="eb-secs">{sections.map(([n, ws]) => <span key={n}>Sec {n}: {ws.length}</span>)}</p>}
          <ul className="eb-writers">{shown.map((w) => <li key={w.id}><i style={{ background: ink(w.name) }} aria-hidden>{w.name.split(" ").map((x) => x[0]).slice(0, 2).join("")}</i><Link href={`/org/campus/students/${w.id}`}><b>{w.name}</b><small>{w.roll ?? "—"} · {w.section}</small></Link><span data-short={w.pct != null && w.pct < SHORT_LIMIT}>{w.pct != null ? `${w.pct}%` : "—"}</span></li>)}</ul>
          {!all && writers.length > shown.length && <Link href={allHref} className="eb-more">Show all {writers.length} students</Link>}
        </>)}
    </div>
  );
}
