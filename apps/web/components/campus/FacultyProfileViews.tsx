import { AlertTriangle, BookOpen, CalendarClock, Coffee, GraduationCap, Repeat, Users } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { EmptyState } from "@/components/org/ui";
import { attendanceCompliance, capabilioPerformance, classesOf, collegePerformance, DAY_NAMES, hm, substitutionsOf, todayOf, workloadOf, type ClassRow } from "@/lib/campus/teaching";
import { COLOURS, WeekCalendar, type CalPeriod, type CalSlot } from "./WeekCalendar";
import { ink, initials } from "./people-shared";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const CARD = "rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5";
const TINTS = ["#e8edff", "#ffeadd", "#e0f5ee", "#f1eafd"];
/** The same colour for a subject everywhere (dashboard, timetable, cards). */
const colourOf = (codes: string[]) => { const sorted = [...new Set(codes)].sort(); return (code: string) => COLOURS[Math.max(0, sorted.indexOf(code)) % COLOURS.length]; };

export interface FacultyHeader { collegeId: string; staffId: string; staffRowId: string; name: string; employeeNo: string; department: string | null; designation: string | null; qualification: string | null; joinedOn: Date | null; experienceYears: number | null }
const istDate = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

/** The faculty dashboard: who they are, today, the week's load, subjects, and what needs attention. */
export async function FacultyDashboard({ h }: { h: FacultyHeader }) {
  const day = istDate();
  const [classes, work, today, subs, att, [pending], [mentorReqs]] = await Promise.all([
    classesOf(h.collegeId, h.staffId), workloadOf(h.collegeId, h.staffId), todayOf(h.collegeId, h.staffId, day), substitutionsOf(h.collegeId, h.staffId), attendanceCompliance(h.collegeId, h.staffId),
    q<{ n: number }>("select count(*)::int n from teach.submissions s join teach.projects p on p.id=s.project_id where p.college_id=$1 and p.created_by=$2 and s.graded_at is null", [h.collegeId, h.staffId]),
    q<{ n: number }>("select count(*)::int n from social.mentor_requests where college_id=$1 and status='pending' and mentor_id=(select auth_id from social.directory where college_id=$1 and platform_id=$2 limit 1)", [h.collegeId, h.staffId]),
  ]);
  const colour = colourOf(classes.map((c) => c.code));
  const students = classes.reduce((a, c) => a + c.students, 0);
  const subjects = new Set(classes.map((c) => c.code)).size;
  const tenure = h.joinedOn ? Math.max(0, Math.floor((Date.now() - h.joinedOn.getTime()) / 31_557_600_000)) : null;
  const creds = (h.qualification ?? "").split(/[,;/]/).map((c) => c.trim()).filter(Boolean);
  const maxMin = Math.max(60, ...work.byDay.map((d) => d.minutes));
  const pct = att.scheduled ? Math.round((100 * att.taken) / att.scheduled) : null;
  const nowHm = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(11, 16);
  const missed = today.filter((t) => t.kind === "class" && !t.taken && t.ends && t.ends < nowHm);
  const todays = today.filter((t) => t.kind === "class" || t.kind === "covering").length;

  return (
    <div className="flex flex-col gap-5">
      <section className="overflow-hidden rounded-3xl border border-[var(--m-rule)] bg-[#fff]">
        <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_auto]" style={{ background: "radial-gradient(circle at 90% 0, #ffd9bd, transparent 45%), radial-gradient(circle at 10% 120%, #d9e0ff, transparent 50%), #fbfaf6" }}>
          <div className="flex flex-wrap items-center gap-5">
            <span className="grid h-20 w-20 shrink-0 place-items-center rounded-3xl text-[28px] font-bold text-[#fff]" style={{ background: ink(h.name) }} aria-hidden>{initials(h.name)}</span>
            <div className="min-w-0">
              <h2 className="font-lp-display text-[26px] font-bold leading-tight">{h.name}</h2>
              <p className="mt-1 text-[14px] text-[var(--m-muted)]">{[h.designation, h.department].filter(Boolean).join(" · ")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="rounded-full bg-[#fff] px-3 py-1 text-[12.5px] font-bold">ID {h.employeeNo}</span>
                {creds.map((c) => <span key={c} className="rounded-full bg-[#0c1020] px-3 py-1 text-[12.5px] font-bold text-[#fff]">{c}</span>)}
                {h.experienceYears != null && <span className="rounded-full bg-[#fff] px-3 py-1 text-[12.5px] font-semibold">{h.experienceYears} years experience</span>}
                {tenure != null && <span className="rounded-full bg-[#fff] px-3 py-1 text-[12.5px] font-semibold">{tenure < 1 ? "New this year" : `${tenure} years here`}</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3 self-center rounded-2xl bg-[rgba(255,255,255,.75)] px-5 py-4">
            <CalendarClock size={22} aria-hidden /><div><p className="text-[12px] text-[var(--m-muted)]">Today</p><p className="font-lp-display text-[18px] font-bold">{todays} {todays === 1 ? "class" : "classes"}</p></div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[
          { l: "Subjects", v: subjects, s: `${classes.length} classes`, i: BookOpen },
          { l: "Weekly teaching", v: hm(work.weekMinutes), s: work.departmentAverageMinutes ? `department average ${hm(work.departmentAverageMinutes)}` : `${work.weekPeriods} periods`, i: Repeat },
          { l: "Students taught", v: students.toLocaleString("en-IN"), s: "across their classes", i: Users },
          { l: "Attendance taken", v: pct == null ? "—" : `${pct}%`, s: att.scheduled ? `${att.taken} of ${att.scheduled} classes, last 14 days` : "no classes scheduled", i: GraduationCap },
        ].map((k, i) => (
          <div key={k.l} className="rounded-2xl p-5" style={{ background: TINTS[i % 4] }}>
            <k.i size={18} aria-hidden /><p className="mt-3 font-lp-display text-[30px] font-bold leading-none">{k.v}</p><p className="mt-2 text-[13px] font-bold">{k.l}</p><p className="text-[12px] text-[#3d4152]">{k.s}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className={CARD}>
          <h3 className="font-lp-display text-[16px] font-bold">Today</h3>
          {today.length === 0 ? <p className="mt-3 text-[13px] text-[var(--m-muted)]">No periods are set up for the college.</p> : (
            <ol className="mt-4 flex flex-col gap-2">
              {today.map((t) => {
                const [bg, fg] = t.code ? colour(t.code) : ["#f4f2ec", "#55596a"];
                return (
                  <li key={t.period} className="grid grid-cols-[64px_1fr] items-stretch gap-3">
                    <div className="text-right text-[12px] leading-tight text-[var(--m-muted)]"><b className="block text-[13px] text-[#0c1020]">{t.starts ?? "—"}</b>{t.label}</div>
                    {t.kind === "break" ? <div className="flex items-center gap-2 rounded-xl border border-dashed border-[#e3d3a6] bg-[#fffaf0] px-3 py-2 text-[12.5px] font-semibold text-[#8a5a00]"><Coffee size={14} aria-hidden />Break</div>
                      : t.kind === "free" ? <div className="rounded-xl border border-dashed border-[var(--m-rule)] px-3 py-2 text-[12.5px] text-[var(--m-muted)]">Free period</div>
                      : (
                        <div className="rounded-xl border-l-4 px-3 py-2" style={{ background: bg, borderColor: fg }}>
                          <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-bold" style={{ color: fg }}>{t.code} <span className="font-semibold text-[#0c1020]">{t.title}</span>
                            {t.kind === "covering" && <em className="rounded-full bg-[#fff] px-2 py-0.5 text-[11px] not-italic">Covering</em>}
                            {t.kind === "covered" && <em className="rounded-full bg-[#fff] px-2 py-0.5 text-[11px] not-italic">Taken by a colleague</em>}
                            {t.kind === "class" && <em className={`rounded-full px-2 py-0.5 text-[11px] not-italic ${t.taken ? "bg-[#dcf3e6]" : "bg-[#fff]"}`}>{t.taken ? "Attendance taken" : "Attendance pending"}</em>}
                          </p>
                          <p className="text-[12px] text-[#3d4152]">{t.where}</p>
                        </div>
                      )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <div className="flex flex-col gap-5">
          <section className={CARD}>
            <h3 className="font-lp-display text-[16px] font-bold">This week’s load</h3>
            <div className="mt-4 grid grid-cols-6 items-end gap-3">
              {work.byDay.map((d) => (
                <div key={d.weekday} className="flex flex-col items-center gap-1.5">
                  <small className="text-[11px] font-bold">{d.minutes ? hm(d.minutes) : "—"}</small>
                  <div className="flex h-28 w-full items-end rounded-xl bg-[#f4f2ec]"><div className="w-full rounded-xl" style={{ height: `${Math.max(d.minutes ? 8 : 0, (100 * d.minutes) / maxMin)}%`, background: "linear-gradient(180deg,#ff8a4c,#ff5701)" }} /></div>
                  <small className="text-[11.5px] text-[var(--m-muted)]">{DAY_NAMES[d.weekday]}</small>
                  <small className="text-[10.5px] text-[var(--m-muted)]">{d.free} free</small>
                </div>
              ))}
            </div>
          </section>
          <section className={CARD}>
            <h3 className="flex items-center gap-2 font-lp-display text-[16px] font-bold"><AlertTriangle size={16} className="text-[#ff5701]" aria-hidden /> Needs attention</h3>
            <ul className="mt-3 flex flex-col gap-2 text-[13.5px]">
              {missed.length > 0 && <li>Attendance not taken for {missed.length} class{missed.length === 1 ? "" : "es"} today: {missed.map((m) => m.code).join(", ")}</li>}
              {(pending?.n ?? 0) > 0 && <li>{pending.n} project submission{pending.n === 1 ? "" : "s"} waiting to be graded</li>}
              {(mentorReqs?.n ?? 0) > 0 && <li>{mentorReqs.n} mentoring request{mentorReqs.n === 1 ? "" : "s"} waiting</li>}
              {subs.filter((s) => s.role === "covering" && s.on_date >= day).length > 0 && <li>Covering {subs.filter((s) => s.role === "covering" && s.on_date >= day).length} class(es) for colleagues</li>}
              {missed.length + (pending?.n ?? 0) + (mentorReqs?.n ?? 0) === 0 && <li className="text-[var(--m-muted)]">Nothing needs attention right now.</li>}
            </ul>
          </section>
        </div>
      </div>

      <section>
        <h3 className="mb-3 font-lp-display text-[16px] font-bold">Subjects</h3>
        {classes.length === 0 ? <EmptyState title="No subjects assigned" body="Subjects appear here once the head of department assigns them." /> : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {classes.map((c) => { const [bg, fg] = colour(c.code); return (
              <article key={c.offeringId} className="rounded-2xl border-l-4 p-5" style={{ background: bg, borderColor: fg }}>
                <p className="text-[12px] font-bold" style={{ color: fg }}>{c.code}</p><h4 className="font-lp-display text-[16px] font-bold leading-snug">{c.title}</h4>
                <p className="mt-1 text-[12.5px] text-[#3d4152]">{c.label}</p><p className="mt-2 text-[12.5px] font-semibold">{c.students} students{c.credits ? ` · ${c.credits} credits` : ""}</p>
              </article>); })}
          </div>
        )}
      </section>
    </div>
  );
}

/** Subjects, workload, the timetable with free hours and substitutions. (Attendance taken is the existing table, rendered by the page.) */
export async function TeachingView({ h, view }: { h: FacultyHeader; view: string }) {
  if (view === "subjects") {
    const classes = await classesOf(h.collegeId, h.staffId);
    const colour = colourOf(classes.map((c) => c.code));
    return classes.length === 0 ? <EmptyState title="No subjects assigned" body="The head of department assigns subjects to staff." /> : (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{classes.map((c: ClassRow) => { const [bg, fg] = colour(c.code); return (
        <article key={c.offeringId} className="rounded-2xl border-l-4 p-5" style={{ background: bg, borderColor: fg }}><p className="text-[12px] font-bold" style={{ color: fg }}>{c.code}</p><h4 className="font-lp-display text-[16px] font-bold">{c.title}</h4><p className="mt-1 text-[12.5px]">{c.label}</p><p className="mt-2 text-[12.5px] font-semibold">{c.students} students{c.credits ? ` · ${c.credits} credits` : ""}</p></article>); })}</div>
    );
  }
  if (view === "workload") {
    const w = await workloadOf(h.collegeId, h.staffId);
    const max = Math.max(60, ...w.byDay.map((d) => d.minutes));
    const diff = w.departmentAverageMinutes != null ? w.weekMinutes - w.departmentAverageMinutes : null;
    return (
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl p-5" style={{ background: TINTS[0] }}><p className="text-[12.5px] font-bold">Weekly teaching</p><p className="font-lp-display text-[32px] font-bold">{hm(w.weekMinutes)}</p><p className="text-[12.5px]">{w.weekPeriods} periods</p></div>
          <div className="rounded-2xl p-5" style={{ background: TINTS[1] }}><p className="text-[12.5px] font-bold">Daily average</p><p className="font-lp-display text-[32px] font-bold">{hm(Math.round(w.weekMinutes / Math.max(1, w.byDay.filter((d) => d.periods).length)))}</p><p className="text-[12.5px]">on days they teach</p></div>
          <div className="rounded-2xl p-5" style={{ background: TINTS[2] }}><p className="text-[12.5px] font-bold">Compared with the department</p><p className="font-lp-display text-[32px] font-bold">{diff == null ? "—" : `${diff >= 0 ? "+" : "−"}${hm(Math.abs(diff))}`}</p><p className="text-[12.5px]">{w.departmentAverageMinutes ? `average ${hm(w.departmentAverageMinutes)} a week` : "no department figure"}</p></div>
        </div>
        <section className={CARD}>
          <h3 className="font-lp-display text-[16px] font-bold">Teaching hours by day</h3>
          <ul className="mt-4 flex flex-col gap-3">{w.byDay.map((d) => (
            <li key={d.weekday} className="grid grid-cols-[48px_1fr_150px] items-center gap-3 text-[13px]"><b>{DAY_NAMES[d.weekday]}</b>
              <div className="h-3 rounded-full bg-[#f1efe9]"><div className="h-3 rounded-full" style={{ width: `${(100 * d.minutes) / max}%`, background: "linear-gradient(90deg,#ffb48a,#ff5701)" }} /></div>
              <span>{d.minutes ? hm(d.minutes) : "No classes"} · {d.free} free</span></li>))}</ul>
        </section>
      </div>
    );
  }
  // timetable
  const day = istDate();
  const [slots, periods, subs, classes, w] = await Promise.all([
    q<{ weekday: number; period: number; code: string; title: string; label: string; room: string | null }>(
      `select t.weekday, t.period, c.code, c.title, pr.name || ' · Sem ' || s.semester || ' ' || s.name as label, t.room from acad.timetable_slots t join acad.offerings o on o.id=t.offering_id join acad.courses c on c.id=o.course_id join acad.sections s on s.id=t.section_id join acad.programs pr on pr.id=s.program_id where t.college_id=$1 and t.faculty_id=$2`, [h.collegeId, h.staffId]),
    q<CalPeriod>("select period, label, to_char(starts_at,'HH24:MI') starts_at, to_char(ends_at,'HH24:MI') ends_at, coalesce(is_break,false) is_break from acad.periods where college_id=$1", [h.collegeId]),
    substitutionsOf(h.collegeId, h.staffId), classesOf(h.collegeId, h.staffId), workloadOf(h.collegeId, h.staffId),
  ]);
  if (slots.length === 0) return <EmptyState title="No timetable yet" body="This member has no period on the timetable." />;
  const calSlots: CalSlot[] = slots.map((s) => ({ weekday: s.weekday, period: s.period, code: s.code, title: s.title, detail: [s.label, s.room].filter(Boolean).join(" · ") }));
  void day; void classes;
  return (
    <div className="flex flex-col gap-4">
      <WeekCalendar slots={calSlots} periods={periods} />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={CARD}><h3 className="font-lp-display text-[16px] font-bold">Free periods</h3>
          <ul className="mt-3 grid grid-cols-3 gap-2">{w.byDay.map((d) => <li key={d.weekday} className="rounded-xl bg-[#f4f2ec] p-3 text-center"><b className="block text-[18px] font-lp-display">{d.free}</b><small className="text-[11.5px] text-[var(--m-muted)]">{DAY_NAMES[d.weekday]}</small></li>)}</ul></section>
        <section className={CARD}><h3 className="font-lp-display text-[16px] font-bold">Class substitutions</h3>
          {subs.length === 0 ? <p className="mt-3 text-[13px] text-[var(--m-muted)]">No substitutions in the last 30 days.</p> : (
            <ul className="mt-3 flex flex-col gap-2 text-[13px]">{subs.slice(0, 8).map((s, i) => <li key={i}><b>{s.on_date}</b> · period {s.period} · {s.code}, {s.label}<br /><span className="text-[var(--m-muted)]">{s.role === "covering" ? `Covered for ${s.other ?? "a colleague"}` : `Covered by ${s.other ?? "a colleague"}`}{s.reason ? ` · ${s.reason}` : ""}</span></li>)}</ul>)}</section>
      </div>
    </div>
  );
}

/** The college's view of how their teaching is going, then the Capabilio snapshot. */
export async function PerformanceView({ h }: { h: FacultyHeader }) {
  const [courses, att, snap] = await Promise.all([collegePerformance(h.collegeId, h.staffId), attendanceCompliance(h.collegeId, h.staffId), capabilioPerformance(h.collegeId, h.staffRowId)]);
  const rate = att.scheduled ? Math.round((100 * att.taken) / att.scheduled) : null;
  const bar = (label: string, v: number | null, max = 100) => (
    <div key={label}><div className="flex justify-between text-[13px]"><span className="font-semibold">{label}</span><span className="text-[var(--m-muted)]">{v ?? "—"}</span></div><div className="mt-1.5 h-2.5 rounded-full bg-[#f1efe9]"><div className="h-2.5 rounded-full" style={{ width: `${v == null ? 0 : Math.min(100, (100 * v) / max)}%`, background: "linear-gradient(90deg,#9db0fb,#4361ee)" }} /></div></div>
  );
  return (
    <div className="flex flex-col gap-6">
      <section>
        <h3 className="mb-3 font-lp-display text-[17px] font-bold">College performance</h3>
        <div className="mb-4 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl p-5" style={{ background: TINTS[0] }}><p className="text-[12.5px] font-bold">Attendance taken on time</p><p className="font-lp-display text-[30px] font-bold">{rate == null ? "—" : `${rate}%`}</p><p className="text-[12.5px]">{att.taken} of {att.scheduled} classes, last 14 days</p></div>
          <div className="rounded-2xl p-5" style={{ background: TINTS[1] }}><p className="text-[12.5px] font-bold">Courses taught</p><p className="font-lp-display text-[30px] font-bold">{courses.length}</p><p className="text-[12.5px]">{courses.reduce((a, c) => a + c.students, 0)} student places</p></div>
          <div className="rounded-2xl p-5" style={{ background: TINTS[2] }}><p className="text-[12.5px] font-bold">Average class attendance</p><p className="font-lp-display text-[30px] font-bold">{courses.filter((c) => c.attendance_pct != null).length ? `${(courses.reduce((a, c) => a + (c.attendance_pct ?? 0), 0) / courses.filter((c) => c.attendance_pct != null).length).toFixed(1)}%` : "—"}</p><p className="text-[12.5px]">students in their courses</p></div>
        </div>
        {courses.length === 0 ? <EmptyState title="No courses yet" body="Results and attendance of their students appear here." /> : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{courses.map((c) => (
            <article key={c.code} className={CARD}><p className="text-[12px] font-bold text-[var(--m-muted)]">{c.code}</p><h4 className="font-lp-display text-[15px] font-bold leading-snug">{c.title}</h4>
              <div className="mt-4 flex flex-col gap-3">{bar("Pass percentage", c.pass_pct)}{bar("Average marks", c.avg_marks)}{bar("Class attendance", c.attendance_pct)}</div>
              {c.pass_pct == null && <p className="mt-3 text-[12px] text-[var(--m-muted)]">Results are not out yet for this course.</p>}</article>))}</div>
        )}
      </section>
      <section>
        <h3 className="mb-3 font-lp-display text-[17px] font-bold">Capabilio performance</h3>
        {!snap ? <EmptyState title="No Capabilio score yet" body="Teaching, mentoring and research scores appear here once the staff member uses Capabilio." /> : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
            <div className="rounded-2xl p-6" style={{ background: "radial-gradient(circle at 90% 0, #ffd2ad, transparent 55%), #fff0e4" }}><p className="text-[12.5px] font-bold">Overall score</p><p className="font-lp-display text-[56px] font-bold leading-none">{snap.overall_score ?? "—"}</p><p className="mt-2 text-[12px]">{snap.updated_at ? `Updated ${snap.updated_at.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}</p></div>
            <div className={`${CARD} grid gap-4 sm:grid-cols-2`}>{bar("Teaching quality", snap.teaching_quality)}{bar("Student feedback", snap.student_feedback, 5)}{bar("Mentoring", snap.mentoring)}{bar("Research output", snap.research_output)}{bar("Innovation", snap.innovation)}
              <div className="flex gap-6 text-[13px]"><span><b className="font-lp-display text-[18px]">{snap.courses_published ?? 0}</b><br />courses published</span><span><b className="font-lp-display text-[18px]">{snap.sessions_conducted ?? 0}</b><br />sessions held</span></div></div>
          </div>
        )}
      </section>
    </div>
  );
}
