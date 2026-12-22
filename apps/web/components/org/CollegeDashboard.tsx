import type { ReactNode } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { OrgContext } from "@/lib/org/context";
import { untyped } from "@/lib/org/db";
import { loadHome } from "@/lib/org/home";
import { loadJoiningTrend } from "@/lib/org/joining";
import { loadElos } from "@/lib/org/roster";
import { buildSetupChecklist } from "@/lib/org/setup";
import { byBranch, countByDay } from "@/lib/org/pulse-data";
import { canViewFaculty } from "@/lib/org/roles";
import { loadIntegrityReport, REPORT_DAYS } from "@/lib/integrity/report";
import { loadFacultyOverview } from "@/lib/staff/overview";
import { formatDateTime } from "./ui";
import { LiveRefresh } from "./LiveRefresh";

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
const INK = "text-app-charcoal";
const MUTED = "text-app-muted";
const TRACK = "bg-[rgba(120,100,50,0.13)]";

function Card({ title, note, link, children, className = "" }: { title: string; note?: string; link?: [string, string]; children: ReactNode; className?: string }) {
  return (
    <section className={`o-card min-w-0 p-5 ${className}`} aria-label={title}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <div>
          <h2 className={`text-[15px] font-extrabold ${INK}`}>{title}</h2>
          {note && <p className={`mt-0.5 text-[12px] ${MUTED}`}>{note}</p>}
        </div>
        {link && <Link href={link[1]} className="shrink-0 text-[12.5px] font-bold underline">{link[0]}</Link>}
      </div>
      {children}
    </section>
  );
}
const Empty = ({ children }: { children: ReactNode }) => <p className={`text-[13px] leading-relaxed ${MUTED}`}>{children}</p>;

/**
 * The college's live dashboard for leadership and the placement office. Every figure comes from records and is re-read each minute.
 * Each block shows only to someone whose permissions let them open the page behind it.
 */
export async function CollegeDashboard({ ctx, service, name }: { ctx: OrgContext; service: SupabaseClient<Database>; name: string | null }) {
  const db = untyped(service);
  const can = (p: Parameters<typeof ctx.permissions.has>[0]) => ctx.permissions.has(p);
  const seesStudents = can("students") || can("insights");
  const seesNames = can("students");
  const placements = can("placements");
  const [home, joining, students, faculty, profileRes, postsRes, matsRes, projRes, driveRes] = await Promise.all([
    loadHome(service, ctx),
    loadJoiningTrend(service, ctx.institutionId),
    // ponytail: recomputed every refresh; cache per college if a large intake makes the page slow
    seesStudents ? loadIntegrityReport(service, ctx.institutionId) : Promise.resolve([]),
    canViewFaculty(ctx.role) ? loadFacultyOverview(service, ctx) : Promise.resolve(null),
    db.from("org_profiles").select("is_public, bio, website_url").eq("institution_id", ctx.institutionId).maybeSingle(),
    db.from("org_posts").select("id", { count: "exact", head: true }).eq("institution_id", ctx.institutionId).eq("status", "published"),
    db.from("class_materials").select("share_id").eq("institution_id", ctx.institutionId).limit(3000),
    db.from("class_projects").select("id", { count: "exact", head: true }).eq("institution_id", ctx.institutionId),
    service.from("opportunities").select("id", { count: "exact", head: true }).eq("institution_id", ctx.institutionId),
  ]);
  const { kpis, alerts, upcoming, queue } = home;

  const ids = students.map((s) => s.userId);
  const parts = Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => ids.slice(i * 150, (i + 1) * 150));
  const since = daysAgo(REPORT_DAYS);
  const [intents, elos, solves] = await Promise.all([
    Promise.all(parts.map(async (p) => ((await db.from("student_career_intent").select("student_id").in("student_id", p).not("primary_career_id", "is", null)).data ?? []) as { student_id: string }[])),
    Promise.all(parts.map((p) => loadElos(service, p))),
    Promise.all(parts.map(async (p) => ((await db.from("arena_challenge_completions").select("user_id, completed_at").in("user_id", p).eq("is_correct", true).gte("completed_at", since).order("completed_at", { ascending: false }).limit(2000)).data ?? []) as { user_id: string; completed_at: string }[])),
  ]);
  const rows = students.map((s) => ({ ...s, signals: Object.values(s.counts).reduce((n, v) => n + (v ?? 0), 0) + s.rapid + s.similar.length }));
  const practising = rows.filter((r) => r.solved > 0).length;
  const done = solves.flat().sort((a, b) => (a.completed_at < b.completed_at ? 1 : -1));
  const days = countByDay(done.map((d) => d.completed_at), REPORT_DAYS);
  const peak = Math.max(1, ...days.map((d) => d.n));
  const branches = byBranch(rows);
  const names = new Map(rows.map((r) => [r.userId, r.name]));

  const journey = [
    { label: "Joined", n: kpis.students, href: "/org/students", show: true },
    { label: "Chose a career", n: intents.flat().length, href: "/org/career", show: seesStudents },
    { label: "Rated", n: elos.reduce((n, m) => n + m.size, 0), href: "/org/insights", show: seesStudents },
    { label: "Practising", n: practising, href: "/org/integrity", show: seesStudents },
    { label: "Placed", n: kpis.placed, href: "/org/outcomes", show: placements && can("outcomes") },
  ].filter((j) => j.show);
  const widest = Math.max(1, ...journey.map((j) => j.n));

  const steps = buildSetupChecklist({
    profilePublic: Boolean((profileRes.data as { is_public: boolean } | null)?.is_public),
    hasBio: Boolean((profileRes.data as { bio: string | null } | null)?.bio),
    hasWebsite: Boolean((profileRes.data as { website_url: string | null } | null)?.website_url),
    publishedPosts: postsRes.count ?? 0,
    materials: new Set(((matsRes.data ?? []) as { share_id: string }[]).map((m) => m.share_id)).size,
    projects: projRes.count ?? 0,
    drives: driveRes.count ?? 0,
    students: kpis.students,
  }, ctx.permissions);
  const doneSteps = steps.filter((s) => s.done).length;
  const nextStep = can("members") ? steps.find((s) => !s.done) : undefined;

  // "Dr. Kavita Menon" must greet Kavita, not "Dr."
  const first = name?.trim().replace(/^((dr|prof|mr|mrs|ms|shri|smt)\.?\s+)+/i, "").split(/\s+/)[0];
  const at = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const stats = [
    seesStudents && ["Solved in 30 days", done.length],
    ["Open projects", kpis.openProjects],
    placements && ["Company visits", kpis.openDrives],
    placements && ["Applications", kpis.applicants],
    faculty && ["Teaching staff", faculty.totals.staff],
  ].filter(Boolean) as [string, number][];

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-[13px] font-semibold ${MUTED}`}>{today}{first ? `, welcome back ${first}` : ""}</p>
          <h1 className={`o-serif mt-1 max-w-3xl text-[26px] leading-[1.1] md:text-[34px] ${INK}`}>{ctx.institutionName}</h1>
        </div>
        <div className="max-w-full rounded-2xl bg-[#1d1708] px-4 py-2"><LiveRefresh at={at} /></div>
      </header>

      <section className="ws-hero p-5 md:p-7" aria-label="Student journey">
        <h2 className="text-[15px] font-extrabold text-[#fff]">Where your students are on the way to a job</h2>
        <ol className="mt-5 flex min-w-0 flex-col gap-2.5">
          {journey.map((j, i) => (
            <li key={j.label}>
              <Link href={j.href} className="grid grid-cols-[104px_1fr_auto] items-center gap-3 sm:grid-cols-[140px_1fr_96px]">
                <span className="text-[13px] font-semibold text-[#fff]/80">{j.label}</span>
                <span className="block h-9 overflow-hidden rounded-r-full bg-[#fff]/[0.07]">
                  <span className="block h-full rounded-r-full transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${j.n === 0 ? 0 : Math.max(3, pct(j.n, widest))}%`, background: "linear-gradient(90deg,#8a6200,#f0c040)", opacity: 1 - i * 0.09 }} />
                </span>
                <span className="text-right"><span className="text-[22px] font-black tabular-nums text-[#fff]">{j.n}</span>{i > 0 && kpis.students > 0 && <span className="ml-1.5 text-[11.5px] text-[#fff]/60">{pct(j.n, kpis.students)}%</span>}</span>
              </Link>
            </li>
          ))}
        </ol>
        <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-3 border-t border-[#fff]/15 pt-4">
          {stats.map(([k, v]) => <div key={k}><dt className="text-[12px] text-[#fff]/65">{k}</dt><dd className="text-[24px] font-black leading-tight tabular-nums text-[#fff]">{v}</dd></div>)}
        </dl>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-3">
        {seesStudents && (
          <Card title="Practice, last 30 days" note="Correct Arena solves each day" className="lg:col-span-2">
            <div className="flex h-32 items-end gap-[3px]" role="img" aria-label={`${done.length} solves in 30 days`}>
              {days.map((d) => <span key={d.day} title={`${d.day}: ${d.n}`} className="min-w-0 flex-1 rounded-t" style={{ height: `${Math.max(3, (d.n / peak) * 100)}%`, background: d.n ? "var(--o-gradient)" : "rgba(120,100,50,0.14)" }} />)}
            </div>
            {done.length === 0 && <p className={`mt-3 text-[13px] ${MUTED}`}>No student has solved a challenge in this period.</p>}
          </Card>
        )}

        <Card title="Needs attention">
          {alerts.length === 0 && !nextStep ? <Empty>Nothing needs you right now.</Empty> : (
            <ul className="space-y-3">
              {alerts.map((a) => <li key={a.label}><Link href={a.href} className="block hover:underline"><span className={`block text-[13.5px] font-bold ${INK}`}>{a.label}</span><span className={`block text-[12px] ${MUTED}`}>{a.sub}</span></Link></li>)}
              {nextStep && (
                <li className="border-t border-app-border pt-3">
                  <p className={`text-[12px] ${MUTED}`}>College set-up, {doneSteps} of {steps.length} done. Next:</p>
                  {nextStep.href ? <Link href={nextStep.href} className={`text-[13.5px] font-bold underline ${INK}`}>{nextStep.label}</Link> : <p className={`text-[13.5px] font-bold ${INK}`}>{nextStep.label}</p>}
                </li>
              )}
            </ul>
          )}
        </Card>

        {seesStudents && (
          <Card title="Branches" note="How much of each branch is practising" link={seesNames ? ["Students", "/org/students"] : undefined} className="lg:col-span-2">
            {branches.length === 0 ? <Empty>Branches appear once students join.</Empty> : (
              <ul className="space-y-3">
                {branches.map((b) => (
                  <li key={b.branch} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
                    <span className={`truncate text-[13px] font-semibold ${INK}`}>{b.branch}</span>
                    <span className={`block h-3 overflow-hidden rounded-full ${TRACK}`}><span className="block h-full rounded-full" style={{ width: `${pct(b.practising, b.students)}%`, background: "var(--o-gradient)" }} /></span>
                    <span className={`text-[12px] tabular-nums ${MUTED}`}>{b.practising} of {b.students}{b.signals ? `, ${b.signals} with signals` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {seesNames && (
          <Card title="Latest solves" link={["Progress", "/org/integrity"]}>
            {done.length === 0 ? <Empty>Solves appear here as students make them.</Empty> : (
              <ul className="space-y-2.5">
                {done.slice(0, 6).map((d, i) => <li key={`${d.user_id}-${d.completed_at}-${i}`} className="flex justify-between gap-3 text-[13px]"><span className={`truncate font-semibold ${INK}`}>{names.get(d.user_id) ?? "A student"}</span><span className={`shrink-0 ${MUTED}`}>{formatDateTime(d.completed_at)}</span></li>)}
              </ul>
            )}
          </Card>
        )}

        {faculty && (
          <Card title="Faculty development" link={["Faculty", "/org/faculty"]}>
            <ul className="space-y-3">
              {([["Subject checks taken", faculty.totals.checksTaken, faculty.totals.subjects], ["Unit modules finished", faculty.totals.modulesFinished, faculty.totals.modulesTotal]] as const).map(([l, n, of]) => (
                <li key={l}><p className="flex justify-between text-[13px]"><span className={`font-semibold ${INK}`}>{l}</span><span className={MUTED}>{n} of {of}</span></p><span className={`mt-1 block h-2.5 overflow-hidden rounded-full ${TRACK}`}><span className="block h-full rounded-full" style={{ width: `${pct(n, of)}%`, background: "var(--o-gradient)" }} /></span></li>
              ))}
            </ul>
            <p className={`mt-3 text-[12.5px] ${MUTED}`}>{faculty.totals.attention} of {faculty.totals.staff} may need support.</p>
          </Card>
        )}

        <Card title="Intake" note="Students who joined, by year">
          {joining.length === 0 ? <Empty>Appears when students join.</Empty> : (
            <ul className="space-y-2">
              {joining.map((y) => <li key={y.year} className="grid grid-cols-[44px_1fr_auto] items-center gap-2 text-[12.5px]"><span className={MUTED}>{y.year}</span><span className={`h-2.5 overflow-hidden rounded-full ${TRACK}`}><span className="block h-full rounded-full" style={{ width: `${pct(y.joined, Math.max(...joining.map((j) => j.joined), 1))}%`, background: "var(--o-gradient)" }} /></span><span className={`font-bold tabular-nums ${INK}`}>{y.joined}</span></li>)}
            </ul>
          )}
        </Card>

        <Card title="Next 14 days">
          {upcoming.length === 0 ? <Empty>No events or deadlines in the next two weeks.</Empty> : (
            <ul className="space-y-2.5">
              {upcoming.map((u) => <li key={`${u.kind}-${u.title}-${u.at}`}><Link href={u.href} className="block hover:underline"><span className={`block truncate text-[13px] font-semibold ${INK}`}>{u.title}</span><span className={`block text-[12px] ${MUTED}`}>{formatDateTime(u.at)}</span></Link></li>)}
            </ul>
          )}
        </Card>

        {can("classroom") && queue.length > 0 && (
          <Card title="Waiting for a grade" link={["Projects", "/org/projects"]}>
            <ul className="space-y-2.5">
              {queue.map((q) => <li key={q.groupId}><Link href={`/org/projects/${q.projectId}`} className="block hover:underline"><span className={`block truncate text-[13px] font-semibold ${INK}`}>{q.groupName}</span><span className={`block truncate text-[12px] ${MUTED}`}>{q.projectTitle}</span></Link></li>)}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
