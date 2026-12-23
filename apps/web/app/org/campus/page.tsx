import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarCheck,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  BookX,
  Clock,
  IndianRupee,
  MessageSquareWarning,
  Plus,
  Upload,
} from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { campusCollegeId, campusQuery } from "@/lib/campus/db";
import { CAMPUS_MODULES } from "@/lib/campus/modules";
import { EmptyState } from "@/components/org/ui";
import { LiveRefresh } from "@/components/dashboard/LiveRefresh";
import {
  AttendanceByProgrammeChart,
  AttendanceSplitDonut,
  SemesterTelemetryChart,
  type ProgAttendancePoint,
  type SemResultsPoint,
} from "@/components/campus/TelemetryCharts";
import { HomeAiInsights } from "@/components/campus/HomeAiInsights";

export const metadata: Metadata = { title: "Overview — Campus OS" };

const CAREER_TOOLS = [
  { label: "Student progress", href: "/org/students" },
  { label: "Materials", href: "/org/materials" },
  { label: "Projects", href: "/org/projects" },
  { label: "Companies", href: "/org/companies" },
  { label: "Curriculum", href: "/org/curriculum" },
  { label: "Career intent", href: "/org/career" },
  { label: "Insights", href: "/org/insights" },
  { label: "Outcomes", href: "/org/outcomes" },
  { label: "Team & access", href: "/org/team" },
];

const n = (v: unknown) => Number(v ?? 0);
const num = (v: unknown) => n(v).toLocaleString("en-IN");
const inr = (v: unknown) =>
  n(v) >= 1e7
    ? `₹${(n(v) / 1e7).toFixed(2)} crore`
    : n(v) >= 1e5
      ? `₹${(n(v) / 1e5).toFixed(1)} lakh`
      : `₹${num(v)}`;
const one = async (sql: string, id: string) =>
  (await campusQuery<{ v: unknown }>(sql, id))[0]?.v;

function shortProgName(name: string): string {
  const clean = name
    .replace(/^B\.?\s*Tech\.?\s*/i, "")
    .replace(/^M\.?\s*Tech\.?\s*/i, "M-")
    .replace(/^B\.?\s*Sc\.?\s*/i, "BSc ")
    .replace(/^Diploma\s+/i, "Dip ")
    .replace(/^MCA\s+Computer Applications$/i, "MCA")
    .replace(/^Bachelor of\s+/i, "")
    .replace(/Computer Science/i, "CS")
    .replace(/Cyber Security/i, "Cyber")
    .replace(/Computers/i, "Comp")
    .replace(/\s+and\s+/gi, " & ")
    .trim();
  return clean.length <= 12 ? clean : clean.slice(0, 12).trim();
}

/** Institutional overview dashboard for Campus OS. */
export default async function CampusHome({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const sp = await searchParams;
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { money } = await campusAccess(ctx.institutionId, ctx.role);
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) {
    return (
      <EmptyState
        title="Campus OS is not set up for this college"
        body="This college has no ERP records linked yet."
      />
    );
  }

  const [
    students,
    staff,
    teachingStaff,
    attendanceCounts,
    outstanding,
    attendance,
    complaints,
    overdue,
    waiting,
    toPay,
    hostelCount,
    busCount,
    deptCount,
    courseCount,
    progAttRows,
    semRows,
    openHostelRows,
  ] = await Promise.all([
    one("select count(*) v from sis.students where college_id=$1", collegeId),
    one("select count(*) v from hr.staff where college_id=$1", collegeId),
    one("select count(*) v from hr.staff where college_id=$1 and kind<>'non_teaching'", collegeId),
    campusQuery<{ shortage: string; tracked: string }>(
      `select count(*) filter (where pct < 75) shortage, count(pct) tracked
       from (select student_id, 100.0*sum(classes_attended)/nullif(sum(classes_held),0) pct
             from att.course_attendance where college_id=$1 group by student_id) rates`,
      collegeId
    ),
    one(
      "select coalesce(sum(amount_due-amount_paid),0) v from fin.fee_ledger where college_id=$1",
      collegeId
    ),
    one(
      "select round(100.0*sum(classes_attended)/nullif(sum(classes_held),0),1) v from att.course_attendance where college_id=$1",
      collegeId
    ),
    one(
      "select count(*) v from hostel.complaints where college_id=$1 and status<>'resolved'",
      collegeId
    ),
    one(
      "select count(*) v from library.issues where college_id=$1 and returned_on is null and due_on < current_date",
      collegeId
    ),
    one(
      "select count(*) v from fin.expenses where college_id=$1 and status='submitted'",
      collegeId
    ),
    one(
      "select count(*) v from fin.expenses where college_id=$1 and status='approved'",
      collegeId
    ),
    one(
      "select count(*) v from campus.student_services where college_id=$1 and residence='hostel'",
      collegeId
    ),
    one(
      "select count(*) v from campus.student_services where college_id=$1 and transport='college_bus'",
      collegeId
    ),
    one("select count(*) v from acad.departments where college_id=$1", collegeId),
    one("select count(*) v from acad.courses where college_id=$1", collegeId),
    campusQuery<{ name: string; pct: string; students: string }>(
      `select p.name, round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1) pct, count(distinct a.student_id) students
         from att.course_attendance a
         join sis.students s on s.id=a.student_id
         join acad.programs p on p.id=s.program_id
        where a.college_id=$1
        group by p.name having sum(a.classes_held)>0 and sum(a.classes_attended) is not null
        order by pct desc
        limit 10`,
      collegeId
    ),
    campusQuery<{ semester: number; pass_pct: string; avg_sgpa: string; total: string }>(
      `select r.semester,
              round(100.0*count(*) filter (where r.result ilike 'pass%')/nullif(count(*),0),1) pass_pct,
              round(avg(r.sgpa),2) avg_sgpa,
              count(*) total
         from exam.semester_results r
        where r.college_id=$1
        group by r.semester
        order by r.semester asc`,
      collegeId
    ),
    campusQuery<{
      id: string;
      student_id: string;
      full_name: string;
      block: string | null;
      room_no: string | null;
      category: string;
      body: string;
      created_at: Date;
    }>(
      `select h.id, h.student_id, s.full_name, v.hostel_block block, v.room_no, h.category, h.body, h.created_at
         from hostel.complaints h
         join sis.students s on s.id=h.student_id
         left join campus.student_services v on v.student_id=s.id
        where h.college_id=$1 and h.status<>'resolved'
        order by h.created_at desc
        limit 6`,
      collegeId
    ),
  ]);

  const totalStudents = n(students);
  const totalStaff = n(staff);
  const teachCount = n(teachingStaff);
  const attPct = Number(attendance ?? 0);
  const shortCount = n(attendanceCounts[0]?.shortage);
  const tracked = n(attendanceCounts[0]?.tracked);
  const onTrackCount = Math.max(0, tracked - shortCount);
  const hostelN = n(hostelCount);
  const busN = n(busCount);
  const hostelShare = totalStudents > 0 ? Math.round((hostelN / totalStudents) * 100) : 0;
  const busShare = totalStudents > 0 ? Math.round((busN / totalStudents) * 100) : 0;

  const snapshotTime = new Date().toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });

  const progAttData: ProgAttendancePoint[] = progAttRows.map((r) => ({
    name: r.name,
    short: shortProgName(r.name),
    pct: n(r.pct),
    students: n(r.students),
  }));

  const semData: SemResultsPoint[] = semRows.map((r) => ({
    semester: `S${r.semester}`,
    passPct: n(r.pass_pct),
    avgSgpa: n(r.avg_sgpa),
    records: n(r.total),
  }));

  type Severity = "warn" | "bad" | "info";
  const alerts = [
    {
      key: "approvals",
      metric: num(waiting),
      title: "Expenses awaiting approval",
      cta: "Review",
      href: "/org/campus/finance?v=expenses&status=submitted",
      severity: "warn" as Severity,
      icon: Clock,
      on: money && n(waiting) > 0,
    },
    {
      key: "payments",
      metric: num(toPay),
      title: "Approved expenses ready to pay",
      cta: "Open",
      href: "/org/campus/finance?v=expenses&status=approved",
      severity: "info" as Severity,
      icon: IndianRupee,
      on: money && n(toPay) > 0,
    },
    {
      key: "shortage",
      metric: num(shortCount),
      title: "Students below 75% attendance",
      cta: "Inspect",
      href: "/org/campus/attendance",
      severity: "warn" as Severity,
      icon: AlertTriangle,
      on: shortCount > 0,
    },
    {
      key: "fees",
      metric: inr(outstanding),
      title: "Fee balance still unpaid",
      cta: "Ledger",
      href: "/org/campus/finance",
      severity: "info" as Severity,
      icon: IndianRupee,
      on: money && n(outstanding) > 0,
    },
    {
      key: "overdue",
      metric: num(overdue),
      title: "Library books overdue",
      cta: "Check",
      href: "/org/campus/library?v=overdue",
      severity: "bad" as Severity,
      icon: BookX,
      on: n(overdue) > 0,
    },
    {
      key: "complaints",
      metric: num(complaints),
      title: "Hostel complaints open",
      cta: "Open",
      href: "/org/campus#hostel-complaints",
      severity: "info" as Severity,
      icon: MessageSquareWarning,
      on: n(complaints) > 0,
    },
  ].filter((a) => a.on);

  const metrics = [
    { label: "Students", value: num(totalStudents), detail: `${num(deptCount)} departments`, href: "students" },
    { label: "Faculty & staff", value: num(totalStaff), detail: `${num(teachCount)} teaching staff`, href: "faculty" },
    { label: "Attendance", value: attendance == null ? "—" : `${attPct.toFixed(1)}%`, detail: tracked ? "75% target" : "No records yet", href: "attendance" },
    { label: "Below 75%", value: tracked ? num(shortCount) : "—", detail: `${num(tracked)} tracked`, href: "attendance" },
    { label: "Overdue books", value: num(overdue), detail: "Library returns", href: "library?v=overdue" },
    money
      ? { label: "Unpaid fees", value: inr(outstanding), detail: `${num(waiting)} expense approvals`, href: "finance" }
      : { label: "Hostel issues", value: num(complaints), detail: "Open complaints", href: "hostel?v=complaints" },
  ];

  const planned = CAMPUS_MODULES.filter((m) => m.planned);

  return (
    <div className="campus-home flex flex-col gap-5">
      <LiveRefresh />

      <header className="campus-heading">
        <div>
          <h1>Overview</h1>
          <p>{ctx.institutionName} · {num(courseCount)} courses · Updated {snapshotTime} IST</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/org/campus/academics?v=departments"><BookOpen size={16} /> Academics</Link>
          <Link href="/org/campus/attendance"><CalendarCheck size={16} /> View attendance</Link>
        </div>
      </header>

      <section aria-label="Campus summary" className="campus-metrics">
        {metrics.map(({ label, value, detail, href }) => (
          <Link key={label} href={`/org/campus/${href}`}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{detail}</small>
          </Link>
        ))}
      </section>

      {/* Attendance and actions */}
      <section aria-label="Attendance and actions" className="grid gap-4 xl:grid-cols-12">
        {/* Attendance by programme bar panel */}
        <article className="cos-card flex flex-col overflow-hidden xl:col-span-7">
          <div className="cos-panel-head">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#4361ee]" aria-hidden="true" />
              <h2 className="font-lp-display text-[13.5px] font-semibold text-[var(--m-ink)]">
                Attendance by programme
              </h2>

            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--m-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-[#4361ee]" aria-hidden="true" />
                ≥75%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-[#b7843f]" aria-hidden="true" />
                &lt;75%
              </span>
              <Link
                href="/org/campus/attendance?v=programs"
                className="cos-mono text-[11px] font-semibold text-[var(--m-accent-ink)] hover:underline"
              >
                View details →
              </Link>
            </div>
          </div>
          <div className="p-4 pt-3">
            <AttendanceByProgrammeChart data={progAttData} />
          </div>
        </article>

        {/* Pending actions */}
        <article className="cos-card flex flex-col overflow-hidden xl:col-span-5">
          <div className="cos-panel-head">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${alerts.length > 0 ? "bg-[#b7843f]" : "bg-[#4361ee]"}`}
                aria-hidden="true"
              />
              <h2 className="font-lp-display text-[13.5px] font-semibold text-[var(--m-ink)]">
                Needs attention
              </h2>
            </div>
            <span
              className={`cos-mono rounded px-2 py-0.5 text-[10.5px] font-semibold ${
                alerts.length > 0
                  ? "border border-[#f5d8aa] bg-[#fef4e6] text-[#a14b07]"
                  : "border border-[#c3d1e3] bg-[#eef1fb] text-[#0c1020]"
              }`}
            >
              {alerts.length > 0 ? `${alerts.length} open` : "All clear"}
            </span>
          </div>

          {alerts.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <p className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">
                No pending actions
              </p>
              <p className="mt-1 text-[13px] text-[var(--m-muted)]">
                No overdue books, attendance alerts, or pending complaints need action right now.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--m-rule)]/70">
              {alerts.map((a) => {
                const Icon = a.icon;

                return (
                  <li key={a.key}>
                    <Link
                      href={a.href}
                      className="group relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--m-ground)]/80"
                    >
                      <Icon size={17} className={a.severity === "bad" ? "text-app-rose" : a.severity === "warn" ? "text-app-warning" : "text-[var(--m-off)]"} aria-hidden="true" />
                      <span className="min-w-0 flex-1 text-[13px] font-medium">{a.title}</span>
                      <span className="cos-num shrink-0 text-[16px] text-[var(--m-ink)]">
                        {a.metric}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-[11.5px] font-semibold text-[var(--m-accent-ink)]">
                        <span className="sr-only">{a.cta}</span>
                        <ArrowUpRight size={12} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </article>
      </section>

      {/* Academic results and campus services */}
      <section aria-label="Academic metrics" className="grid gap-4 xl:grid-cols-12">
        <article className="cos-card flex flex-col overflow-hidden xl:col-span-7">
          <div className="cos-panel-head">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#7f2d4b]" aria-hidden="true" />
              <h2 className="font-lp-display text-[13.5px] font-semibold text-[var(--m-ink)]">
                Semester results
              </h2>

            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--m-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-[#c3d1e3]" aria-hidden="true" />
                Pass %
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3 rounded bg-[#0c1020]" aria-hidden="true" />
                Avg SGPA
              </span>
              <Link
                href="/org/campus/results"
                className="cos-mono text-[11px] font-semibold text-[var(--m-accent-ink)] hover:underline"
              >
                View results →
              </Link>
            </div>
          </div>
          <div className="p-4 pt-3">
            <SemesterTelemetryChart data={semData} />
          </div>
        </article>

        {/* Campus health donut panel */}
        <article className="cos-card flex flex-col overflow-hidden xl:col-span-5">
          <div className="cos-panel-head">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#0c1020]" aria-hidden="true" />
              <h2 className="font-lp-display text-[13.5px] font-semibold text-[var(--m-ink)]">
                Attendance and campus services
              </h2>
            </div>
            <span className="cos-mono text-[10.5px] text-[var(--m-muted)]">
              {num(totalStudents)} total
            </span>
          </div>
          <div className="flex flex-1 flex-col justify-between gap-4 p-4">
            {tracked > 0 && <AttendanceSplitDonut
              onTrack={onTrackCount}
              shortage={shortCount}
              overallPct={attPct}
            />}
            {totalStudents > tracked && <p className="text-center text-sm text-[var(--m-muted)]">{num(totalStudents - tracked)} students without attendance records</p>}

            <div className="grid grid-cols-2 gap-2 border-t border-[var(--m-rule)] pt-3">
              <div className="rounded-lg bg-[var(--m-ground)] px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--m-muted)]">
                  <span className="h-2 w-2 rounded-full bg-[#4361ee]" aria-hidden="true" />
                  On track
                </p>
                <p className="cos-num mt-1 text-[17px] text-[var(--m-ink)]">{num(onTrackCount)}</p>
              </div>
              <div className="rounded-lg bg-[var(--m-ground)] px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--m-muted)]">
                  <span className="h-2 w-2 rounded-full bg-[#b7843f]" aria-hidden="true" />
                  Shortage
                </p>
                <p className="cos-num mt-1 text-[17px] text-[var(--m-ink)]">{num(shortCount)}</p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div>
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[var(--m-muted)]">Hostel residents</span>
                  <span className="cos-mono font-semibold text-[var(--m-ink)]">
                    {num(hostelN)} ({hostelShare}%)
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--m-ground)]">
                  <div className="cos-bar h-full rounded-full bg-[#7b8da8]" style={{ width: `${hostelShare}%` }} />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[var(--m-muted)]">College bus riders</span>
                  <span className="cos-mono font-semibold text-[var(--m-ink)]">
                    {num(busN)} ({busShare}%)
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--m-ground)]">
                  <div className="cos-bar h-full rounded-full bg-[#0c1020]" style={{ width: `${busShare}%` }} />
                </div>
              </div>
            </div>
          </div>
        </article>
      </section>

      {/* Embedded AI Insights: Ask Campus OS + Dropout-Risk & Placement Readiness */}
      <HomeAiInsights collegeId={collegeId} query={sp.q} />

      {/* Live Hostel Complaints panel on College Admin Home */}
      <section id="hostel-complaints" aria-label="Open hostel complaints" className="scroll-mt-20">
        <div className="cos-card overflow-hidden">
          <div className="cos-panel-head">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${openHostelRows.length > 0 ? "bg-[#b7843f]" : "bg-[#4361ee]"}`}
                aria-hidden="true"
              />
              <h2 className="font-lp-display text-[13.5px] font-semibold text-[var(--m-ink)]">
                Open hostel complaints
              </h2>
              <span className="cos-mono rounded bg-[var(--m-ground)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--m-muted)]">
                {num(complaints)} open
              </span>
            </div>
            <Link
              href="/org/campus/hostel?v=complaints"
              className="inline-flex items-center gap-1 cos-mono text-[11px] font-semibold text-[var(--m-accent-ink)] hover:underline"
            >
              Manage &amp; resolve <ArrowRight size={12} aria-hidden="true" />
            </Link>
          </div>
          {openHostelRows.length === 0 ? (
            <div className="p-6 text-center text-[13px] text-[var(--m-muted)]">
              All hostel complaints are resolved.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
              {openHostelRows.map((c) => (
                <Link
                  key={c.id}
                  href="/org/campus/hostel?v=complaints"
                  className="cos-lift flex flex-col gap-2 rounded-[12px] border border-[var(--m-rule)] bg-[#fff] p-4 transition-colors hover:border-[var(--m-accent)]/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-lp-display text-[14.5px] font-semibold text-[var(--m-ink)]">
                        {c.full_name}
                      </p>
                      <p className="cos-mono truncate text-[10.5px] text-[var(--m-muted)]">
                        {c.block ? `Block ${c.block}` : "Hostel"}
                        {c.room_no ? ` · Room ${c.room_no}` : ""}
                      </p>
                    </div>
                    <span className="cos-mono shrink-0 rounded bg-[#fef4e6] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#a14b07]">
                      {c.category}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-[12.5px] leading-snug text-[var(--m-muted)]">{c.body}</p>
                  <p className="cos-mono mt-auto text-[10.5px] text-[var(--m-off)]">
                    Raised {new Date(c.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Setup and career tools */}
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="cos-card flex flex-col justify-between gap-4 overflow-hidden p-5">
          <div>
            <h2 className="font-lp-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--m-ink)]">
              Expand your college records
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--m-muted)]">
              Add new departments and courses directly in Academics, or bulk-import students, staff, books, and vendors from a spreadsheet.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/org/campus/academics?v=departments"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] transition-colors hover:bg-[var(--m-accent)]"
            >
              <Plus size={14} aria-hidden="true" />
              Departments & courses
            </Link>
            <Link
              href="/org/campus/import"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--m-rule)] bg-[#fff] px-4 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] transition-colors hover:border-[var(--m-accent)]"
            >
              <Upload size={13} aria-hidden="true" />
              Import data
            </Link>
          </div>
        </div>

        <div className="cos-card p-5">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-lp-display text-[14.5px] font-semibold text-[var(--m-ink)]">
              Capabilio career tools
            </h2>
            <Link
              href="/org?view=career"
              className="text-[12.5px] font-semibold text-[var(--m-accent-ink)] hover:text-[var(--m-ink)]"
            >
              Open dashboard
            </Link>
          </div>
          <ul className="grid grid-cols-2 gap-1.5 md:grid-cols-3">
            {CAREER_TOOLS.map((t) => (
              <li key={t.href}>
                <Link
                  href={t.href}
                  className="group flex items-center justify-between gap-2 rounded-lg border border-transparent px-3 py-2 text-[12.5px] font-medium text-[var(--m-muted)] transition-colors hover:border-[var(--m-rule)] hover:bg-[var(--m-ground)] hover:text-[var(--m-ink)]"
                >
                  <span className="truncate">{t.label}</span>
                  <ArrowUpRight size={12} className="shrink-0 opacity-0 transition-opacity group-hover:opacity-70" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Planned modules strip */}
      {planned.length > 0 && (
        <section aria-label="Planned modules" className="border-t border-[var(--m-rule)] pt-4">
          <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-[var(--m-ink)]">Planned modules</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {planned.map((m) => (
              <Link
                key={m.key}
                href={`/org/campus/${m.key}`}
                className="rounded-full border border-dashed border-[var(--m-soft)] bg-[#fff]/60 px-3 py-1 text-[12px] font-medium text-[var(--m-muted)] transition-colors hover:border-[var(--m-accent)] hover:bg-[#fff] hover:text-[var(--m-ink)]"
              >
                {m.label}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
