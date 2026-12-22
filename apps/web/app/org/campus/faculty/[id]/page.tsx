import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { decryptPii } from "@/lib/campus/pii-read";
import { Bar, Card, KV, ProfileHeader, ProfileTabs } from "@/components/campus/ProfileKit";
import { StaffActivity } from "@/components/campus/StaffActivity";
import { FacultyDashboard, PerformanceView, TeachingView } from "@/components/campus/FacultyProfileViews";

import { WeekCalendar, type CalPeriod } from "@/components/campus/WeekCalendar";
import { DataTable, type TableRow } from "@/components/campus/DataTable";
import { EmptyState } from "@/components/org/ui";
import { StaffStatusActions } from "@/components/campus/PeopleForms";
import { StatCard, tintStyle } from "@/components/campus/Cards";
import type { ReactNode } from "react";

const TINT = "faculty";
const Fact = ({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: string }) => <StatCard tint={TINT} label={label} value={<span className={tone}>{value}</span>} hint={hint} />;

export const metadata: Metadata = { title: "Staff member — Campus OS" };

const TEACHING_TABS = [
  { key: "profile", label: "Overview" }, { key: "teaching", label: "Teaching" }, { key: "performance", label: "Performance" },
];
const OFFICE_TABS = [{ key: "profile", label: "Overview" }];
const TEACHING_VIEWS = [["subjects", "Subjects"], ["workload", "Workload"], ["timetable", "Timetable"], ["taken", "Attendance taken"]] as const;
const plain = (rows: unknown[]): TableRow[] => (rows as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : typeof v === "bigint" ? Number(v) : ((v as TableRow[string]) ?? null)])));
const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const day = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

export default async function StaffProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; section?: string; course?: string }> }) {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const P = [collegeId, id];

  const [st] = await q<{ user_id: string | null; employee_no: string; kind: string; designation: string | null; qualification: string | null; joined_on: Date | null; status: string; phone_enc: string | null; full_name: string | null; email: string | null; department: string | null; avatar_url: string | null; portfolio_slug: string | null; portfolio_public: boolean | null }>(
    `select h.user_id, h.employee_no, h.kind, h.designation, h.qualification, h.joined_on, h.status, h.phone_enc, u.full_name, u.email, d.name department, pr.avatar_url, pr.portfolio_slug, pr.portfolio_public
       from hr.staff h left join platform.users u on u.id=h.user_id left join acad.departments d on d.id=h.department_id left join public.profiles pr on lower(pr.email)=lower(u.email)
      where h.college_id=$1 and h.id=$2`, P);
  if (!st) notFound();
  const teaching = st.kind !== "non_teaching";
  const TABS = teaching ? TEACHING_TABS : OFFICE_TABS;
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : "profile";
  const base = `/org/campus/faculty/${id}`;
  const uid = st.user_id ?? "00000000-0000-0000-0000-000000000000";

  const [expRow] = await q<{ experience_years: number | null }>("select experience_years from hr.staff_profiles where college_id=$1 and user_id=$2", [collegeId, uid]);
  const H = { collegeId, staffId: uid, staffRowId: id, name: st.full_name ?? st.employee_no, employeeNo: st.employee_no, department: st.department, designation: st.designation, qualification: st.qualification, joinedOn: st.joined_on, experienceYears: expRow?.experience_years ?? null };
  const view = tab === "teaching" ? (TEACHING_VIEWS.some(([k]) => k === sp.section) ? sp.section! : "subjects") : tab;
  const body = await (async () => {
    if (tab === "profile" && teaching) return <div className="flex flex-col gap-5"><StaffActivity collegeId={collegeId} staffId={uid} staffRowId={id} /><FacultyDashboard h={H} /></div>;
    if (tab === "performance") return <PerformanceView h={H} />;
    if (view === "subjects" || view === "workload" || view === "timetable") return <TeachingView h={H} view={view} />;
    if (tab === "profile") {
      const [pf] = await q<{ experience_years: number | null }>("select experience_years from hr.staff_profiles where college_id=$1 and user_id=$2", [collegeId, uid]);
      const [load] = await q<{ subjects: string; sections: string; students: string; sessions: string }>(
        `select count(distinct o.course_id) subjects, count(distinct o.section_id) sections,
                (select count(distinct x.student_id) from acad.section_students x where x.section_id in (select section_id from acad.offerings where college_id=$1 and faculty_id=$2)) students,
                (select count(*) from att.sessions a where a.college_id=$1 and a.taken_by=$2) sessions
           from acad.offerings o where o.college_id=$1 and o.faculty_id=$2`, [collegeId, uid]);
      const tenure = st.joined_on ? Math.max(0, Math.floor((Date.now() - st.joined_on.getTime()) / 31_557_600_000)) : null;
      return (
        <div className="flex flex-col gap-5">
          {teaching && <div className="grid grid-cols-2 gap-4 xl:grid-cols-4"><Fact label="Subjects assigned" value={load.subjects} /><Fact label="Classes taught" value={load.sections} /><Fact label="Students taught" value={Number(load.students).toLocaleString("en-IN")} /><Fact label="Class attendance taken" value={load.sessions} hint="sessions marked" /></div>}
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Fact label="Total experience" value={pf?.experience_years != null ? `${pf.experience_years} years` : "—"} />
            <Fact label="At this college" value={tenure != null ? (tenure < 1 ? "Under a year" : `${tenure} years`) : "—"} hint={st.joined_on ? `since ${st.joined_on.getFullYear()}` : undefined} />
          </div>
          <Card title="Employment"><KV items={[["Employee number", st.employee_no], ["Designation", st.designation], ["Department", st.department], ["Kind", st.kind.replace(/_/g, " ")], ["Joined", st.joined_on ? day(st.joined_on) : null], ["Mobile", decryptPii(st.phone_enc)], ["Email", st.email]]} /></Card>
        </div>
      );
    }
    if (view === "subjects") {
      const rows = await q(`select c.code, c.title, p.name program, s.semester, s.name section, c.credits, (select count(*) from acad.section_students ss where ss.section_id=s.id) students
        from acad.offerings o join acad.courses c on c.id=o.course_id join acad.sections s on s.id=o.section_id join acad.programs p on p.id=s.program_id where o.college_id=$1 and o.faculty_id=$2 order by p.name, s.semester, c.code`, [collegeId, uid]);
      return rows.length ? <DataTable noun="subjects" rows={plain(rows)} columns={[{ key: "code", label: "Code" }, { key: "title", label: "Subject" }, { key: "program", label: "Programme" }, { key: "semester", label: "Sem" }, { key: "section", label: "Section" }, { key: "credits", label: "Credits" }, { key: "students", label: "Students" }]} /> : <EmptyState title="No subjects assigned" body="The head of department has not assigned any subject to this member yet." />;
    }
    if (view === "timetable") {
      const [slots, periods] = await Promise.all([
        q<{ weekday: number; period: number; room: string | null; code: string | null; title: string | null; section: string; program: string; semester: number }>(`select t.weekday, t.period, t.room, c.code, c.title, s.name section, p.name program, s.semester from acad.timetable_slots t
          join acad.sections s on s.id=t.section_id join acad.programs p on p.id=s.program_id left join acad.offerings o on o.id=t.offering_id left join acad.courses c on c.id=o.course_id where t.college_id=$1 and t.faculty_id=$2`, [collegeId, uid]),
        q<CalPeriod>("select period, label, to_char(starts_at,'HH24:MI') starts_at, to_char(ends_at,'HH24:MI') ends_at, coalesce(is_break,false) is_break from acad.periods where college_id=$1", [collegeId]),
      ]);
      if (slots.length === 0) return <EmptyState title="No timetable yet" body="This member has no period on the timetable." />;
      return <WeekCalendar periods={periods} slots={slots.map((s) => ({ weekday: s.weekday, period: s.period, code: s.code, title: s.title, detail: [`${s.program} · sem ${s.semester}${s.section}`, s.room].filter(Boolean).join(" · ") }))} />;
    }
    if (view === "taken") {
      const rows = await q(`select a.held_on, a.period, c.code, c.title, p.name program, s.semester, s.name section, a.taken_at,
          (select count(*) from att.marks m where m.session_id=a.id) marked, (select count(*) from att.marks m where m.session_id=a.id and m.present) present
        from att.sessions a join acad.offerings o on o.id=a.offering_id join acad.courses c on c.id=o.course_id join acad.sections s on s.id=o.section_id join acad.programs p on p.id=s.program_id
       where a.college_id=$1 and (a.taken_by=$2 or o.faculty_id=$2) order by a.held_on desc, a.period limit 100`, [collegeId, uid]);
      return rows.length ? <DataTable noun="sessions" rows={plain(rows)} columns={[{ key: "held_on", label: "Class date" }, { key: "period", label: "Period" }, { key: "code", label: "Code" }, { key: "title", label: "Subject" }, { key: "section", label: "Section" }, { key: "taken_at", label: "Attendance taken at" }, { key: "marked", label: "Marked" }, { key: "present", label: "Present" }]} /> : <EmptyState title="No class attendance taken" body="This member has not taken student attendance yet. Each session shows the date, period and the time it was taken." />;
    }
    if (view === "performance") {
      const [sn] = await q<Record<string, number | string | null>>("select overall_score, teaching_quality, student_feedback, mentoring, research_output, innovation, courses_published, sessions_conducted from perf.faculty_snapshots where college_id=$1 and staff_id=$2", P);
      if (!sn) return <EmptyState title="No performance data yet" body="Capabilio teaching scores appear here once the member uses Capabilio." />;
      const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
      return (<div className="flex flex-col gap-5"><div className="grid grid-cols-2 gap-4 xl:grid-cols-4"><Fact label="Overall score" value={sn.overall_score ?? "—"} /><Fact label="Student feedback" value={sn.student_feedback ?? "—"} hint="Out of 5" /><Fact label="Sessions conducted" value={sn.sessions_conducted ?? 0} /><Fact label="Courses published" value={sn.courses_published ?? 0} /></div>
        <Card title="Scores"><div className="grid gap-4 sm:grid-cols-2"><Bar label="Teaching quality" value={n(sn.teaching_quality)} /><Bar label="Mentoring" value={n(sn.mentoring)} /><Bar label="Research output" value={n(sn.research_output)} /><Bar label="Innovation" value={n(sn.innovation)} /></div></Card></div>);
    }
    return null;
  })();

  return (
    <div className="pr flex flex-col gap-5" style={tintStyle(TINT)}>
      <ProfileHeader tint={TINT} name={st.full_name ?? st.employee_no} avatarUrl={st.avatar_url} back={{ href: "/org/campus/faculty", label: "Staff room" }}
        lines={[st.designation ?? "", st.department ?? "", `Emp. no. ${st.employee_no}`]} action={ctx.kind === "admin" ? <StaffStatusActions staffId={id} left={st.status !== "active"} /> : undefined} chips={[{ label: st.status, tone: st.status === "active" ? "ok" : "warn" }, { label: teaching ? "Teaching" : "Non-teaching", tone: "info" }]} />
      <ProfileTabs base={base} tabs={TABS} active={tab} />
      {tab === "teaching" && <nav aria-label="Teaching" className="flex flex-wrap gap-2">{TEACHING_VIEWS.map(([k, l]) => <a key={k} href={`${base}?tab=teaching&section=${k}`} className={view === k ? "sd-chip on" : "sd-chip"}>{l}</a>)}</nav>}
      {body}
    </div>
  );
}
