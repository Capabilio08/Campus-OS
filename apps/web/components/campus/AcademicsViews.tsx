import Link from "next/link";
import { ArrowRight, BookOpen, Building2, Calendar, GraduationCap, Layers, Upload, Users } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { createServiceClient } from "@/lib/supabase/service";
import { listImports } from "@/lib/curriculum/admin-data";
import { tintStyle } from "./Cards";
import { AddCoursePanel, AddDepartmentPanel } from "./AcademicsForms";
import { AddTimetableSlotPanel, PeriodTimingsEditor, type PeriodItem } from "./AcademicsEditors";
import { WeekCalendar } from "./WeekCalendar";
import { ExamsView } from "./ExamsView";
import { AcademicsOverview, departmentHealth, Meter } from "./AcademicsOverview";
import { ink } from "./people-shared";
import { Banner, ClassesScreen, CoursesScreen, CurriculumScreen, ProgrammesScreen, SemesterTimeline } from "./AcademicsScreens";
import "./academics.css";
import { ExamBoard } from "./ExamBoard";
import { ClassSessionDetail } from "./ClassSession";
import type { CalRange } from "./MonthGrid";

export interface AcademicsParams { dept?: string; stream?: string; prog?: string; sec?: string; month?: string; week?: string; programme?: string; q?: string; type?: string; day?: string; exam?: string; all?: string; open?: string; date?: string; show?: string }
const n = (v: unknown) => Number(v ?? 0);
const uuidOk = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
const base = (key: string, extra: Record<string, string | null | undefined> = {}) => `/org/campus/academics?v=${key}${Object.entries(extra).filter(([, v]) => v).map(([k, v]) => `&${k}=${v}`).join("")}`;

const Chip = ({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) => (
  <Link href={href} className={`rounded-full border px-3.5 py-1.5 font-lp-body text-[13px] font-bold ${active ? "border-[var(--m-ink)] bg-[var(--m-ink)] text-[#fff]" : "border-[var(--m-rule)] text-[var(--m-muted)] hover:border-[var(--m-ink)]"}`}>{children}</Link>
);
const Stat = ({ icon: I, v, l }: { icon: typeof Users; v: string | number; l: string }) => <div className="flex items-center gap-2"><span className="cos-chip h-8 w-8 shrink-0"><I size={15} strokeWidth={2.2} /></span><div><p className="cos-num text-[19px] leading-none text-[var(--m-ink)]">{v}</p><p className="font-lp-body text-[11.5px] font-bold text-[var(--m-muted)]">{l}</p></div></div>;
const Empty = ({ t, b }: { t: string; b: string }) => <div className="cos-card border-dashed px-6 py-10 text-center"><p className="font-lp-body text-[14px] font-bold text-[var(--m-ink)]">{t}</p><p className="mx-auto mt-1 max-w-md font-lp-body text-[12.5px] text-[var(--m-muted)]">{b}</p></div>;

export async function AcademicsView({ collegeId, institutionId, view, sp, canEdit = false }: { collegeId: string; institutionId: string; view: string; sp: AcademicsParams; canEdit?: boolean }) {
  const C = [collegeId];
  const departments = await campusQueryParams<{ id: string; code: string; name: string }>("select id, code, name from acad.departments where college_id=$1 order by name", C);

  if (view === "overview") return <AcademicsOverview collegeId={collegeId} />;

  // ------------------------------------------------------------ departments
  if (view === "departments") {
    const rows = await departmentHealth(collegeId);
    return (
      <div className="flex flex-col gap-5">
        {canEdit && <AddDepartmentPanel />}
        {rows.length === 0 ? (
          <Empty t="No departments yet" b="Add your first department above to organize programmes, courses, and staff." />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((d) => (
              <li key={d.id} className="ac-dept" style={{ "--dc": ink(d.name) } as React.CSSProperties}>
                <div><span className="code">{d.code}</span><h3 className="mt-2">{d.name}</h3><p className="hod">{d.hod ? `Head: ${d.hod}` : "No head of department set"}</p></div>
                <div className="ac-nums"><div><b>{d.students.toLocaleString("en-IN")}</b><small>students</small></div><div><b>{d.staff}</b><small>staff</small></div><div><b>{d.programs}</b><small>programmes</small></div><div><b>{d.courses}</b><small>courses</small></div></div>
                <div className="flex flex-col gap-2"><Meter label="Attendance" v={d.attendance} good={85} ok={75} /><Meter label="Pass rate" v={d.pass} good={90} ok={80} /></div>
                <div className="ac-go"><Link href={base("programs", { dept: d.id })} className="inline-flex items-center gap-1 text-[var(--m-accent-ink)]">Programmes <ArrowRight size={12} aria-hidden="true" /></Link><Link href={base("courses", { dept: d.id })} className="inline-flex items-center gap-1 text-[var(--m-muted)]">Courses <ArrowRight size={12} aria-hidden="true" /></Link></div>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------ programmes
  if (view === "programs") return <ProgrammesScreen collegeId={collegeId} dept={uuidOk(sp.dept)} departments={departments} />;

  // ------------------------------------------------------------ courses (department tabs + add course)
  if (view === "courses") {
    const dept = sp.dept === "all" ? null : uuidOk(sp.dept);
    return <CoursesScreen collegeId={collegeId} dept={dept} text={(sp.q ?? "").trim().slice(0, 60)} type={["core", "lab", "elective"].includes(sp.type ?? "") ? sp.type! : ""} departments={departments} add={canEdit ? <AddCoursePanel departments={departments} defaultDeptId={dept} /> : null} />;
  }

  // ------------------------------------------------------------ curriculum
  if (view === "curriculum") return <CurriculumScreen collegeId={collegeId} uploads={await listImports(createServiceClient(), institutionId).catch(() => [])} />;

  // ------------------------------------------------------------ exams & invigilation
  if (view === "exams") {
    const [ex] = await campusQueryParams<{ total: number; soon: number; no_inv: number; mids: number }>(
      "select count(*)::int total, count(*) filter (where exam_on between current_date and current_date + 7)::int soon, count(*) filter (where invigilator_user_id is null and invigilator_name is null and exam_on >= current_date)::int no_inv, count(*) filter (where exam_type in ('mid_1','mid_2','lab_internal'))::int mids from exam.schedule where college_id=$1", C);
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Exams and invigilation" hint="Schedule every exam here. Mid and lab exams open mark entry for teachers." stats={[{ n: ex.total, l: "scheduled" }, { n: ex.soon, l: "in the next 7 days" }, { n: ex.no_inv, l: "need an invigilator" }, { n: ex.mids, l: "mid and lab exams" }]} />
        <ExamsView collegeId={collegeId} sp={sp} canEdit={canEdit} />
      </div>
    );
  }

  // ------------------------------------------------------------ classes and sections
  if (view === "sections") return <ClassesScreen collegeId={collegeId} dept={uuidOk(sp.dept)} departments={departments} />;

  // ------------------------------------------------------------ academic calendar
  if (view === "calendar") {
    const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : new Date().toISOString().slice(0, 7);
    const [cal, exams] = await Promise.all([
      campusQueryParams<{ branch: string; year_of_study: number; semester: number; starts_on: Date; ends_on: Date }>("select branch, year_of_study, semester, starts_on, ends_on from public.academic_calendar where institution_id=$1 order by starts_on", [institutionId]),
      campusQueryParams<{ exam_on: Date; code: string; program: string; session: string | null }>(`select e.exam_on, c.code, p.name program, e.session from exam.schedule e join acad.courses c on c.id=e.course_id join acad.programs p on p.id=e.program_id where e.college_id=$1 and to_char(e.exam_on,'YYYY-MM')=$2`, [collegeId, month]),
    ]);
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const ranges: CalRange[] = cal.map((r) => ({ start: day(r.starts_on), end: day(r.ends_on), label: `${r.branch === "*" ? "All branches" : r.branch}, ${r.year_of_study ? `Y${r.year_of_study} ` : ""}Sem ${r.semester}`, tone: r.semester }));
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Academic calendar" hint="Semester dates and exam days on one calendar." stats={[{ n: new Set(cal.map((r) => `${r.branch}${r.semester}`)).size, l: "semester ranges" }, { n: exams.length, l: "exams this period" }]}><Link href="/org/campus/calendar" className="o-btn">Set semester dates</Link></Banner>
        <SemesterTimeline ranges={ranges.map((r) => ({ label: r.label, start: r.start, end: r.end, tone: r.tone ?? 0 }))} />
        <ExamBoard collegeId={collegeId} base="/org/campus/academics?v=calendar" sp={sp} canEdit={false} ranges={ranges.map((r) => ({ start: r.start, end: r.end, label: r.label, tone: r.tone ?? 0 }))} />
      </div>
    );
  }

  // ------------------------------------------------------------ timetable (weekly calendar with filters + period/break editors)
  const dept = uuidOk(sp.dept);
  const streams = [...new Set((await campusQueryParams<{ stream: string | null }>("select distinct stream from acad.programs where college_id=$1 and stream is not null order by stream", C)).map((r) => r.stream!))];
  const progs = await campusQueryParams<{ id: string; name: string }>("select id, name from acad.programs where college_id=$1 and ($2::uuid is null or department_id=$2) and ($3::text is null or stream=$3) order by name", [collegeId, dept, sp.stream || null]);
  const prog = uuidOk(sp.prog) && progs.some((p) => p.id === sp.prog) ? sp.prog! : progs[0]?.id ?? null;
  const secs = prog ? await campusQueryParams<{ id: string; semester: number; name: string }>("select id, semester, name from acad.sections where college_id=$1 and program_id=$2 order by semester, name", [collegeId, prog]) : [];
  const sec = uuidOk(sp.sec) && secs.some((s) => s.id === sp.sec) ? sp.sec! : secs[0]?.id ?? null;

  const [slots, periodRows, allSecs, allCourses, allTeachers] = await Promise.all([
    sec ? campusQueryParams<{ offering_id: string | null; weekday: number; period: number; room: string | null; code: string | null; title: string | null; faculty: string | null }>(
      `select t.offering_id, t.weekday, t.period, t.room, c.code, c.title, u.full_name faculty
       from acad.timetable_slots t
       left join acad.offerings o on o.id=t.offering_id
       left join acad.courses c on c.id=o.course_id
       left join platform.users u on u.id=coalesce(t.faculty_id, o.faculty_id)
       where t.college_id=$1 and t.section_id=$2`,
      [collegeId, sec],
    ) : Promise.resolve([]),
    campusQueryParams<{ seq: number; label: string; starts_at: string | null; ends_at: string | null; is_break: boolean | null }>(
      `select period as seq, label, to_char(starts_at,'HH24:MI') starts_at, to_char(ends_at,'HH24:MI') ends_at, coalesce(is_break, false) is_break
       from acad.periods where college_id=$1 order by period`,
      C,
    ),
    canEdit ? campusQueryParams<{ id: string; label: string }>(
      `select s.id, p.name || ' · Sem ' || s.semester || ' ' || s.name as label from acad.sections s join acad.programs p on p.id=s.program_id where s.college_id=$1 order by p.name, s.semester, s.name limit 300`,
      C,
    ) : Promise.resolve([]),
    canEdit ? campusQueryParams<{ id: string; label: string }>(
      `select id, code || ' — ' || title as label from acad.courses where college_id=$1 order by code limit 400`,
      C,
    ) : Promise.resolve([]),
    canEdit ? campusQueryParams<{ id: string; label: string }>(
      `select distinct u.id, u.full_name || coalesce(' (' || h.designation || ')', '') as label
       from hr.staff h join platform.users u on u.id=h.user_id
       where h.college_id=$1 and h.status<>'resigned' order by label limit 300`,
      C,
    ) : Promise.resolve([]),
  ]);

  const periodList: PeriodItem[] = periodRows.length > 0
    ? periodRows.map((p) => ({
        period: p.seq,
        label: p.label,
        starts_at: p.starts_at ?? "09:00",
        ends_at: p.ends_at ?? "09:50",
        is_break: Boolean(p.is_break),
      }))
    : [1, 2, 3, 4, 5, 6].map((seq) => ({ period: seq, label: `Period ${seq}`, starts_at: `${String(8 + seq).padStart(2, "0")}:00`, ends_at: `${String(8 + seq).padStart(2, "0")}:50`, is_break: false }));


  const weekStart = (() => { const d = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? new Date(`${sp.week}T00:00:00Z`) : new Date(); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow); d.setUTCHours(0, 0, 0, 0); return d; })();
  const dates = Array.from({ length: 6 }, (_, i) => { const d = new Date(weekStart); d.setUTCDate(d.getUTCDate() + i); return d; });
  const wk = (by: number) => { const d = new Date(weekStart); d.setUTCDate(d.getUTCDate() + by * 7); return d.toISOString().slice(0, 10); };
  const keep = { dept: dept ?? undefined, stream: sp.stream || undefined, prog: prog ?? undefined, sec: sec ?? undefined };
  const openKey = sp.open?.includes("_") ? sp.open.split("_") : null;
  if (openKey && uuidOk(openKey[0]) && Number.isInteger(Number(openKey[1]))) {
    const when = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : new Date().toISOString().slice(0, 10);
    const here = (extra: Record<string, string | null | undefined>) => base("timetable", { ...keep, week: sp.week, ...extra });
    return <ClassSessionDetail collegeId={collegeId} offeringId={openKey[0]} date={when} period={Number(openKey[1])} backHref={here({})} showHref={(x) => here({ open: sp.open, date: when, show: x })} show={sp.show} />;
  }
  const perDay = new Set(slots.map((x) => x.period)).size, teachers = new Set(slots.map((x) => x.faculty).filter(Boolean)).size;
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Timetable" hint="One class's week, with period timings, rooms and teachers." stats={[{ n: slots.length, l: "periods a week" }, { n: Math.max(0, periodList.filter((x) => !x.is_break).length * 6 - slots.length), l: "free periods" }, { n: teachers, l: "teachers" }, { n: perDay, l: "period slots used" }]} />
      <form method="get" className="ac-tt-filter flex flex-wrap items-end gap-3">
        <input type="hidden" name="v" value="timetable" />
        {[["dept", "Department", [["", "All departments"], ...departments.map((d) => [d.id, d.name])], dept ?? ""], ["stream", "Stream", [["", "All streams"], ...streams.map((s) => [s, s])], sp.stream ?? ""], ["prog", "Programme", progs.map((p) => [p.id, p.name]), prog ?? ""], ["sec", "Class", secs.map((s) => [s.id, `Sem ${s.semester}, ${s.name}`]), sec ?? ""]].map(([name, label, opts, val]) => (
          <label key={name as string} className="flex flex-col gap-1 font-lp-body text-[12.5px] font-bold text-[var(--m-muted)]">{label as string}<select name={name as string} defaultValue={val as string} className="o-input min-w-[170px]">{(opts as string[][]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        ))}
        <button type="submit" className="rounded-full bg-[var(--m-ink)] px-5 py-2.5 font-lp-body text-[13px] font-extrabold text-[#fff]">Apply</button>
        {sec && (
          <Link href={`/org/campus/academics/classes/${sec}`} className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--m-rule)] bg-[#fff] px-4 py-2 font-lp-body text-[12.5px] font-extrabold text-[var(--m-ink)] hover:border-[var(--m-ink)]">
            Open live class view <ArrowRight size={13} />
          </Link>
        )}
      </form>

      {canEdit && (
        <div className="flex flex-col gap-3">
          <PeriodTimingsEditor periods={periodList} />
          <AddTimetableSlotPanel sections={allSecs} courses={allCourses} teachers={allTeachers} periods={periodList} defaultSectionId={sec} />
        </div>
      )}

      <section className="cos-card overflow-hidden" aria-label="Weekly timetable">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--m-rule)] px-5 py-3.5">
          <div>
            <h2 className="font-lp-display text-[20px] font-bold text-[var(--m-ink)]">{dates[0].toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })} to {dates[5].toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</h2>
            <p className="font-lp-body text-[12px] text-[var(--m-muted)]">Includes configured period timings, lunch/short breaks, and assigned faculty.</p>
          </div>
          <nav className="flex gap-1.5" aria-label="Change week"><Link href={base("timetable", { ...keep, week: wk(-1) })} className="rounded-full border border-[var(--m-rule)] px-3.5 py-1.5 font-lp-body text-[13px] font-bold hover:border-[var(--m-ink)]">Previous</Link><Link href={base("timetable", keep)} className="rounded-full border border-[var(--m-rule)] px-3.5 py-1.5 font-lp-body text-[13px] font-bold hover:border-[var(--m-ink)]">This week</Link><Link href={base("timetable", { ...keep, week: wk(1) })} className="rounded-full border border-[var(--m-rule)] px-3.5 py-1.5 font-lp-body text-[13px] font-bold hover:border-[var(--m-ink)]">Next</Link></nav>
        </div>
        {slots.length === 0 ? <div className="p-6"><Empty t="No timetable for this class" b="Choose another class, or use Add / Update Timetable Slot above." /></div> : (
          <div className="p-3"><WeekCalendar monday={dates[0].toISOString().slice(0, 10)} periods={periodList} slots={slots.map((s) => ({ weekday: s.weekday, period: s.period, code: s.code, title: s.title, detail: [s.room, s.faculty].filter(Boolean).join(" · ") || "Faculty TBA", href: s.offering_id ? base("timetable", { ...keep, week: sp.week, open: `${s.offering_id}_${s.period}`, date: dates[s.weekday - 1]?.toISOString().slice(0, 10) }) : undefined }))} /></div>
        )}
      </section>
    </div>
  );
}
