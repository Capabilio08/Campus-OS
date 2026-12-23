import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen, Clock, Coffee, MapPin, Users } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "@/components/campus/Cards";

export const metadata: Metadata = { title: "Class live view — Campus OS" };

function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function nowIstHm(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === "hour")?.value ?? "00"}:${parts.find((p) => p.type === "minute")?.value ?? "00"}`;
}

/** Live class command page: running period, teacher, attendance count, today's timetable, and student cards. */
export default async function ClassDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();

  const [sec] = await campusQueryParams<{
    id: string;
    program: string;
    program_id: string;
    semester: number;
    name: string;
    year: string;
  }>(
    `select s.id, p.name program, s.program_id, s.semester, s.name, y.label as year
       from acad.sections s
       join acad.programs p on p.id=s.program_id
       join acad.academic_years y on y.id=s.academic_year_id
      where s.college_id=$1 and s.id=$2 limit 1`,
    [collegeId, id]
  );
  if (!sec) notFound();

  const today = todayIst();
  const nowHm = nowIstHm();
  const dObj = new Date(`${today}T00:00:00Z`);
  const wdRaw = ((dObj.getUTCDay() + 6) % 7) + 1;
  const weekday = wdRaw === 7 ? 1 : wdRaw;

  const [periods, slots, students, [attAgg]] = await Promise.all([
    campusQueryParams<{
      period: number;
      label: string;
      starts_at: string;
      ends_at: string;
      is_break: boolean;
    }>(
      `select period, label, to_char(starts_at,'HH24:MI') starts_at, to_char(ends_at,'HH24:MI') ends_at,
              coalesce(is_break, false) is_break
         from acad.periods
        where college_id=$1
        order by starts_at, period`,
      [collegeId]
    ),
    campusQueryParams<{
      period: number;
      course_code: string | null;
      course_title: string | null;
      teacher: string | null;
      designation: string | null;
      room: string | null;
      taken_at: Date | null;
      present_cnt: string;
      absent_cnt: string;
    }>(
      `select ts.period, c.code course_code, c.title course_title,
              u.full_name teacher, h.designation, ts.room,
              ses.taken_at,
              coalesce((select count(*) from att.marks m where m.session_id=ses.id and m.present=true), 0)::text present_cnt,
              coalesce((select count(*) from att.marks m where m.session_id=ses.id and m.present=false), 0)::text absent_cnt
         from acad.timetable_slots ts
         left join acad.offerings o on o.id=ts.offering_id
         left join acad.courses c on c.id=o.course_id
         left join platform.users u on u.id=coalesce(ts.faculty_id, o.faculty_id)
         left join hr.staff h on h.college_id=$1 and h.user_id=u.id
         left join att.sessions ses on ses.college_id=$1 and ses.offering_id=ts.offering_id and ses.held_on=$4::date and ses.period=ts.period
        where ts.college_id=$1 and ts.section_id=$2 and ts.weekday=$3
        order by ts.period`,
      [collegeId, id, weekday, today]
    ),
    campusQueryParams<{
      id: string;
      full_name: string;
      roll_no: string | null;
      att_pct: string | null;
    }>(
      `select s.id, s.full_name, s.roll_no,
              (select round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1)::text
                 from att.course_attendance a where a.student_id=s.id and a.college_id=$1) att_pct
         from acad.section_students ss
         join sis.students s on s.id=ss.student_id
        where ss.college_id=$1 and ss.section_id=$2 and s.status='active'
        order by s.roll_no nulls last, s.full_name
        limit 200`,
      [collegeId, id]
    ),
    campusQueryParams<{ avg_pct: string | null }>(
      `select round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1)::text avg_pct
         from acad.section_students ss
         join att.course_attendance a on a.student_id=ss.student_id and a.college_id=$1
        where ss.college_id=$1 and ss.section_id=$2`,
      [collegeId, id]
    ),
  ]);

  const slotByPeriod = new Map(slots.map((s) => [s.period, s]));
  const currentPeriod = periods.find((p) => nowHm >= p.starts_at && nowHm <= p.ends_at) ?? null;
  const runningSlot = currentPeriod && !currentPeriod.is_break ? slotByPeriod.get(currentPeriod.period) ?? null : null;

  const todayPresent = slots.reduce((s, r) => s + Number(r.present_cnt), 0);
  const todayAbsent = slots.reduce((s, r) => s + Number(r.absent_cnt), 0);
  const hasTodayMarks = todayPresent + todayAbsent > 0;
  const estPresent = hasTodayMarks
    ? todayPresent
    : Math.round((students.length * Number(attAgg?.avg_pct ?? 0)) / 100);

  return (
    <div className="flex flex-col gap-6" style={tintStyle("academics")}>
      <header className="cos-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/org/campus/academics?v=sections" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--m-muted)] hover:text-[var(--m-ink)]">
            <ArrowLeft size={14} aria-hidden="true" /> All classes
          </Link>
          <div className="flex flex-wrap gap-2">
            <Link href={`/org/campus/academics?v=timetable&prog=${sec.program_id}&sec=${sec.id}`} className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]">
              Edit timetable
            </Link>
            <Link href={`/org/campus/attendance?v=timetable&prog=${sec.program_id}&sec=${sec.id}`} className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]">
              View attendance
            </Link>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-6">
          <div>
            <span className="cos-mono rounded bg-[var(--m-ground)] px-2 py-0.5 text-[11px] font-semibold text-[var(--t-fg)]">
              Year {Math.ceil(sec.semester / 2)} · {sec.year}
            </span>
            <h1 className="mt-2 font-lp-display text-[28px] font-bold leading-tight text-[var(--m-ink)]">
              {sec.program} — Sem {sec.semester}, Section {sec.name}
            </h1>
            <p className="mt-1 text-[13.5px] text-[var(--m-muted)]">
              {students.length} active students · Overall attendance {attAgg?.avg_pct ?? "—"}%
            </p>
          </div>

          {/* Running Now Card */}
          <div className="min-w-[280px] flex-1 max-w-md rounded-2xl border border-[#cfd6f7] bg-[#eef1fb] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 cos-mono text-[10.5px] font-bold uppercase text-[#0c1020]">
                <span className="cos-pulse-dot !h-1.5 !w-1.5" aria-hidden="true" />
                Running now ({nowHm} IST)
              </span>
              {currentPeriod && (
                <span className="cos-mono text-[10.5px] font-semibold text-[#0c1020]">
                  {currentPeriod.starts_at}–{currentPeriod.ends_at}
                </span>
              )}
            </div>
            {currentPeriod?.is_break ? (
              <p className="mt-2 inline-flex items-center gap-1.5 font-lp-display text-[16px] font-semibold text-[#0c1020]">
                <Coffee size={16} aria-hidden="true" />
                {currentPeriod.label}
              </p>
            ) : runningSlot ? (
              <div className="mt-1.5">
                <p className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">
                  {runningSlot.course_code} — {runningSlot.course_title}
                </p>
                <p className="mt-0.5 text-[12.5px] text-[#0c1020]">
                  Teacher: <strong>{runningSlot.teacher ?? "TBA"}</strong>
                  {runningSlot.room ? ` · Room ${runningSlot.room}` : ""}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-[13px] text-[#0c1020]">
                {currentPeriod ? `${currentPeriod.label} — no class mapped in timetable` : "Outside regular class hours"}
              </p>
            )}
          </div>
        </div>
      </header>

      {/* Quick KPI row */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Class strength</p>
          <p className="cos-num mt-1.5 text-[26px] text-[var(--m-ink)]">{students.length}</p>
        </div>
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">{hasTodayMarks ? "Present today" : "Est. present"}</p>
          <p className="cos-num mt-1.5 text-[26px] text-[#0c1020]">{estPresent}</p>
        </div>
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Overall attendance</p>
          <p className="cos-num mt-1.5 text-[26px] text-[var(--m-ink)]">{attAgg?.avg_pct ?? "—"}%</p>
        </div>
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Classes today</p>
          <p className="cos-num mt-1.5 text-[26px] text-[var(--m-ink)]">{slots.length}</p>
        </div>
      </div>

      {/* Today's Timetable */}
      <section className="flex flex-col gap-3">
        <h2 className="font-lp-display text-[17px] font-semibold text-[var(--m-ink)]">
          Today&apos;s timetable ({today})
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {periods.map((p) => {
            const sl = slotByPeriod.get(p.period);
            const active = currentPeriod?.period === p.period;
            if (p.is_break) {
              return (
                <article key={p.period} className={`cos-card flex flex-col justify-center gap-1 bg-[#faf9f5] p-4 ${active ? "ring-2 ring-[#4361ee]" : ""}`}>
                  <span className="cos-mono text-[10.5px] font-semibold text-[var(--m-muted)]">{p.starts_at}–{p.ends_at}</span>
                  <p className="inline-flex items-center gap-1.5 font-lp-display text-[15px] font-semibold text-[#a14b07]">
                    <Coffee size={15} aria-hidden="true" /> {p.label}
                  </p>
                </article>
              );
            }
            return (
              <article key={p.period} className={`cos-card flex flex-col gap-2 p-4 ${active ? "ring-2 ring-[#4361ee]" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="cos-mono text-[10.5px] font-bold text-[var(--t-fg)]">P{p.period} · {p.starts_at}–{p.ends_at}</span>
                  {active && <Pill tone="ok">Now</Pill>}
                </div>
                {sl ? (
                  <>
                    <h3 className="font-lp-display text-[14.5px] font-semibold leading-snug text-[var(--m-ink)]">
                      {sl.course_title ?? sl.course_code}
                    </h3>
                    <p className="text-[12px] text-[var(--m-muted)]">
                      <BookOpen size={11} className="mr-1 inline" aria-hidden="true" />
                      {sl.course_code} · {sl.teacher ?? "Faculty TBA"}
                    </p>
                    <div className="mt-auto flex items-center justify-between border-t border-[var(--m-rule)] pt-2 text-[11px] text-[var(--m-muted)]">
                      <span>{sl.room ? <><MapPin size={10.5} className="mr-0.5 inline" />{sl.room}</> : "Room TBA"}</span>
                      <span className="cos-mono font-semibold text-[#0c1020]">
                        {sl.taken_at ? `${sl.present_cnt} P / ${sl.absent_cnt} A` : <><Clock size={10} className="mr-0.5 inline" />Pending</>}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="my-auto text-[12.5px] text-[var(--m-muted)]">Free period</p>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Class Students (Cards) */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-lp-display text-[17px] font-semibold text-[var(--m-ink)]">
            Class students ({students.length})
          </h2>
          <Users size={16} className="text-[var(--m-muted)]" aria-hidden="true" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {students.map((st) => {
            const pct = Number(st.att_pct ?? 0);
            return (
              <Link key={st.id} href={`/org/campus/students/${st.id}`} className="cos-card cos-lift flex items-center justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <p className="truncate font-lp-display text-[14px] font-semibold text-[var(--m-ink)]">{st.full_name}</p>
                  <p className="cos-mono truncate text-[11px] text-[var(--m-muted)]">{st.roll_no ?? "No roll no."}</p>
                </div>
                {st.att_pct && <Pill tone={pct >= 75 ? "ok" : "warn"}>{st.att_pct}%</Pill>}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
