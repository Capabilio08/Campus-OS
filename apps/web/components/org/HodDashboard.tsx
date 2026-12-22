import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { OrgContext } from "@/lib/org/context";
import { untyped } from "@/lib/org/db";
import { loadHome } from "@/lib/org/home";
import { sameBranch, staffBranchScope } from "@/lib/org/branch-scope";
import { loadCohortInsights } from "@/lib/org/roster-insights";
import { inView } from "@/lib/org/student-progress";
import { loadIntegrityReport, REPORT_DAYS } from "@/lib/integrity/report";
import { loadFacultyOverview } from "@/lib/staff/overview";
import { loadInstitutionAssignments } from "@/lib/staff/assignments";
import { loadConfirmations } from "@/lib/staff/confirmation";
import { canShowAggregates, MIN_GROUP_FOR_AGGREGATES } from "@/lib/staff/status";
import { LiveRefresh } from "./LiveRefresh";

const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
const INK = "text-app-charcoal";
const MUTED = "text-app-muted";

function Ring({ value, label }: { value: number; label: string }) {
  return (
    <div className="grid h-[124px] w-[124px] shrink-0 place-items-center rounded-full" role="img" aria-label={`${value}% ${label}`}
      style={{ background: `radial-gradient(closest-side, var(--m-sheet, #fff) 76%, transparent 77%), conic-gradient(#d89a07 ${value}%, rgba(120,100,50,0.16) 0)` } as CSSProperties}>
      <span className={`text-center ${INK}`}><span className="block text-[28px] font-black leading-none tabular-nums">{value}%</span><span className={`mt-1 block text-[11px] font-semibold ${MUTED}`}>{label}</span></span>
    </div>
  );
}

function Meter({ label, done, of }: { label: string; done: number; of: number }) {
  return (
    <div>
      <p className="flex justify-between gap-3 text-[13px]"><span className={`font-semibold ${INK}`}>{label}</span><span className={`tabular-nums ${MUTED}`}>{done} of {of}</span></p>
      <span className="mt-1.5 block h-2.5 overflow-hidden rounded-full bg-[rgba(120,100,50,0.14)]"><span className="block h-full rounded-full" style={{ width: `${pct(done, of)}%`, background: "var(--o-gradient)" }} /></span>
    </div>
  );
}

function Card({ title, link, children, className = "" }: { title: string; link?: [string, string]; children: ReactNode; className?: string }) {
  return (
    <section className={`o-card min-w-0 p-5 ${className}`} aria-label={title}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className={`text-[15px] font-extrabold ${INK}`}>{title}</h2>
        {link && <Link href={link[1]} className="shrink-0 text-[12.5px] font-bold underline">{link[0]}</Link>}
      </div>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className={`text-[13px] leading-relaxed ${MUTED}`}>{children}</p>;

/**
 * The Head of Department's dashboard: their branch's students and faculty, from records, re-read every minute.
 * Faculty figures are department totals; names appear only for assignment work, which the HOD does, never beside a score.
 */
export async function HodDashboard({ ctx, service, name }: { ctx: OrgContext; service: SupabaseClient<Database>; name: string | null }) {
  const scope = staffBranchScope(ctx);
  const [report, overview, assignments, home] = await Promise.all([
    // ponytail: the whole signal report is recomputed on each refresh; cache it per college if a large branch makes this slow
    loadIntegrityReport(service, ctx.institutionId),
    loadFacultyOverview(service, ctx),
    loadInstitutionAssignments(service, ctx),
    loadHome(service, ctx),
  ]);
  const students = report.filter((s) => !scope || sameBranch(scope, s.branch));
  const cohort = await loadCohortInsights(service, students.map((s) => s.userId));
  const confirmations = await loadConfirmations(service, assignments.map((a) => a.id));
  const staffIds = overview.staff.map((s) => s.membershipId);
  const mentorAsks = staffIds.length ? ((await untyped(service).from("staff_mentor_applications").select("id", { count: "exact", head: true }).in("membership_id", staffIds).eq("status", "pending")).count ?? 0) : 0;

  const rows = students.map((s) => ({ solved: s.solved, rating: null, signals: Object.values(s.counts).reduce((n, v) => n + (v ?? 0), 0) + s.rapid + s.similar.length }));
  const practising = rows.filter((r) => r.solved > 0).length;
  const quiet = rows.filter((r) => inView(r, "quiet")).length;
  const check = rows.filter((r) => inView(r, "check")).length;
  const strong = rows.filter((r) => inView(r, "strong")).length;
  const years = [1, 2, 3, 4].map((y) => ({ y, all: students.filter((s) => s.year === y).length, active: students.filter((s) => s.year === y && s.solved > 0).length }));
  const biggest = Math.max(1, ...years.map((y) => y.all));

  const unconfirmed = conf(assignments, confirmations);
  const idle = overview.staff.filter((s) => s.role === "faculty" && s.subjects.length === 0);
  const { totals } = overview;
  const aggregates = canShowAggregates(totals.staff);

  const actions = [
    unconfirmed.length && { n: unconfirmed.length, text: "assigned subjects not yet confirmed", href: "/staff/assign" },
    idle.length && { n: idle.length, text: "faculty with no subject assigned", href: "/staff/assign" },
    mentorAsks && { n: mentorAsks, text: "mentor applications waiting for you", href: "/staff/mentoring" },
    home.counts.awaitingGrading && { n: home.counts.awaitingGrading, text: "project submissions to grade", href: "/org/projects" },
    check && { n: check, text: "students with exam signals to talk to", href: "/org/integrity?view=check" },
    quiet && { n: quiet, text: `students with nothing solved in ${REPORT_DAYS} days`, href: "/org/integrity?view=quiet" },
  ].filter(Boolean) as { n: number; text: string; href: string }[];

  const at = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const tiles = [
    ["Students", students.length, `${practising} practising`, "/org/students"],
    ["Teaching staff", totals.staff, `${totals.subjects} subjects assigned`, "/staff/assign"],
    ["Open projects", home.kpis.openProjects, `${home.counts.awaitingGrading} to grade`, "/org/projects"],
    ["To confirm", unconfirmed.length, "subjects not yet accepted", "/staff/assign"],
  ] as const;

  return (
    <div className="flex flex-col gap-5">
      <header className="ws-hero p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="o-serif text-[28px] leading-[1.1] text-[#fff] md:text-[36px]">{scope ?? ctx.institutionName}</h1>
            <p className="mt-2 text-[13.5px] text-[#fff]/70">{name ? `${name}, ` : ""}Head of Department, {ctx.institutionName}</p>
          </div>
          <LiveRefresh at={at} />
        </div>
        <ul className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map(([label, value, sub, href]) => (
            <li key={label}>
              <Link href={href} className="glass-dark block rounded-2xl p-4 transition-colors hover:bg-[#fff]/20">
                <span className="block text-[12.5px] font-semibold text-[#fff]/70">{label}</span>
                <span className="mt-1.5 block text-[34px] font-black leading-none tabular-nums text-[#fff]">{value}</span>
                <span className="mt-1.5 block text-[12px] text-[#fff]/65">{sub}</span>
              </Link>
            </li>
          ))}
        </ul>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Card title="Student practice" link={["Student progress", "/org/integrity"]} className="lg:col-span-2">
          {students.length === 0 ? <Empty>No students have joined this branch yet. Their practice, ratings and exam signals appear here as soon as they do.</Empty> : (
            <div className="flex flex-wrap items-center gap-6">
              <Ring value={pct(practising, students.length)} label="practising" />
              <ul className="grid min-w-[15rem] flex-1 grid-cols-3 gap-3">
                {([["Doing well", strong, "strong"], ["Not practising", quiet, "quiet"], ["Needs a talk", check, "check"]] as const).map(([l, n, v]) => (
                  <li key={v}><Link href={`/org/integrity?view=${v}`} className="block rounded-xl border border-app-border p-3 hover:underline"><span className={`block text-[24px] font-black leading-none tabular-nums ${INK}`}>{n}</span><span className={`mt-1 block text-[12px] font-semibold ${MUTED}`}>{l}</span></Link></li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title="Waiting on you">
          <div>
            {actions.length === 0 ? <Empty>Nothing is waiting on you.</Empty> : (
              <ul className="space-y-1">
                {actions.map((a) => (
                  <li key={a.text}><Link href={a.href} className="flex items-baseline gap-3 rounded-lg px-1 py-1.5 hover:bg-[rgba(120,100,50,0.08)]"><span className={`w-8 text-right text-[18px] font-black tabular-nums ${INK}`}>{a.n}</span><span className={`text-[13px] ${INK}`}>{a.text}</span></Link></li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card title="Students by year" link={["All students", "/org/students"]}>
          <div className="flex h-36 items-end gap-4" role="img" aria-label={years.map((y) => `Year ${y.y}: ${y.active} of ${y.all} practising`).join(", ")}>
            {years.map((y) => (
              <div key={y.y} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span className={`text-[12px] font-bold tabular-nums ${INK}`}>{y.all}</span>
                <span className="flex w-full flex-col justify-end overflow-hidden rounded-lg bg-[rgba(120,100,50,0.16)]" style={{ height: `${Math.max(4, (y.all / biggest) * 100)}%` }}>
                  <span className="block w-full" style={{ height: `${pct(y.active, y.all)}%`, background: "var(--o-gradient)" }} />
                </span>
                <span className={`text-[11.5px] ${MUTED}`}>Year {y.y}</span>
              </div>
            ))}
          </div>
          <p className={`mt-3 text-[12px] ${MUTED}`}>The filled part practised in the last {REPORT_DAYS} days.</p>
        </Card>

        <Card title="Ratings">
          {cohort.rated === 0 ? <Empty>No student in this branch has a career rating yet.</Empty> : (
            <ul className="space-y-2">
              {cohort.distribution.map((t) => (
                <li key={t.label} className="grid grid-cols-[88px_1fr_auto] items-center gap-2 text-[12.5px]">
                  <span className={MUTED}>{t.label}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-[rgba(120,100,50,0.14)]"><span className="block h-full rounded-full" style={{ width: `${pct(t.count, cohort.total)}%`, background: t.color }} /></span>
                  <span className={`font-bold tabular-nums ${INK}`}>{t.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Highest rated">
          {cohort.top.length === 0 ? <Empty>Your top students appear once ratings exist.</Empty> : (
            <ol className="space-y-2">
              {cohort.top.map((s, i) => (
                <li key={s.userId} className="flex items-center gap-3 text-[13px]"><span className={`w-4 font-black ${MUTED}`}>{i + 1}</span><span className={`min-w-0 flex-1 truncate font-semibold ${INK}`}>{s.name}</span><span className={`font-black tabular-nums ${INK}`}>{s.rating}</span></li>
              ))}
            </ol>
          )}
        </Card>

        <Card title="Faculty readiness" link={["Department summary", "/org/faculty"]} className="lg:col-span-2">
          <div className="space-y-4">
            <Meter label="Subjects confirmed" done={assignments.length - unconfirmed.length} of={assignments.length} />
            {/* check and module totals over one or two people would be their own figures, beside their names */}
            {aggregates && (
              <>
                <Meter label="Subject checks taken" done={totals.checksTaken} of={totals.subjects} />
                <Meter label="Unit modules finished" done={totals.modulesFinished} of={totals.modulesTotal} />
              </>
            )}
          </div>
          <p className={`mt-4 text-[12.5px] leading-relaxed ${MUTED}`}>
            {aggregates ? (totals.averageScore === null ? "No subject check has been taken yet." : `Department average on subject checks: ${totals.averageScore}%.`) : `Check and module progress shows once there are ${MIN_GROUP_FOR_AGGREGATES} or more teaching staff, so that no number is one person's result.`}
          </p>
        </Card>

        <Card title="Who teaches what" link={["Assign", "/staff/assign"]}>
          {assignments.length === 0 ? <Empty>No subjects assigned yet.</Empty> : (
            <ul className="max-h-64 space-y-2.5 overflow-y-auto">
              {assignments.map((a) => (
                <li key={a.id} className="text-[13px]">
                  <span className={`block font-semibold ${INK}`}>{a.courseTitle}</span>
                  <span className={MUTED}>{a.staffName}{unconfirmed.includes(a.id) ? ", not confirmed" : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Next 14 days" className="lg:col-span-3">
          {home.upcoming.length === 0 ? <Empty>No events or deadlines in the next two weeks.</Empty> : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {home.upcoming.map((u) => (
                <li key={`${u.kind}-${u.title}-${u.at}`}><Link href={u.href} className="flex items-center gap-3">
                  <span className="ws-date" aria-hidden><b>{new Date(u.at).toLocaleDateString("en-IN", { day: "2-digit", timeZone: "Asia/Kolkata" })}</b><span>{new Date(u.at).toLocaleDateString("en-IN", { month: "short", timeZone: "Asia/Kolkata" })}</span></span>
                  <span className="min-w-0"><span className={`block truncate text-[13px] font-semibold ${INK}`}>{u.title}</span><span className={`block truncate text-[12px] ${MUTED}`}>{u.detail}</span></span>
                </Link></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

/** Ids of the assignments the person has not accepted yet; none when confirmation is not switched on. */
function conf(assignments: { id: string }[], c: Awaited<ReturnType<typeof loadConfirmations>>): string[] {
  return c.available ? assignments.filter((a) => !c.byId.get(a.id)?.confirmedAt).map((a) => a.id) : [];
}
