import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { campusCollegeId, campusQuery } from "@/lib/campus/db";
import { moduleByKey } from "@/lib/campus/modules";
import { EmptyState, Panel } from "@/components/org/ui";
import { ModuleHero } from "@/components/campus/ModuleHero";
import { AcademicsView } from "@/components/campus/AcademicsViews";
import { AttendanceView } from "@/components/campus/AttendanceViews";
import { AlumniNetwork } from "@/components/campus/AlumniViews";
import { ExamSeason } from "@/components/campus/ExamSeason";
import { FacultyView } from "@/components/campus/FacultyViews";
import { AdmissionView } from "@/components/campus/AdmissionViews";
import { StudentDirectory } from "@/components/campus/StudentDirectory";
import { CommunityView } from "@/components/campus/CommunityViews";
import { FinanceView } from "@/components/campus/FinanceScreens";
import { TallyView } from "@/components/campus/TallyViews";
import { HostelView } from "@/components/campus/HostelScreens";
import { LibraryView } from "@/components/campus/LibraryScreens";
import { CommitteesView } from "@/components/campus/GovernanceScreens";
import { CampusLifeView } from "@/components/campus/StudentServicesScreens";
import { InventoryView } from "@/components/campus/InventoryScreens";
import { FrontDeskView } from "@/components/campus/FrontDeskScreens";
import { AccreditationView } from "@/components/campus/AccreditationViews";
import { IntegrationsView } from "@/components/campus/OpsViewsB";
import { ResearchView } from "@/components/campus/ResearchScreens";
import { PlacementsView } from "@/components/campus/PlacementScreens";
import { PeopleView } from "@/components/campus/PeopleViews";
import { ResultsView } from "@/components/campus/ResultsScreens";
import { TransportView } from "@/components/campus/TransportScreens";
import { LiveRefresh } from "@/components/dashboard/LiveRefresh";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { DataTable, type TableRow } from "@/components/campus/DataTable";

export const metadata: Metadata = { title: "Campus OS modules — Campus OS" };

const plain = (r: Record<string, unknown>): TableRow =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : typeof v === "bigint" ? Number(v) : (v as TableRow[string]) ?? null]));


/** One ERP module: its pages down the left (the module's views), the selected page on the right. Admin and leadership roles only for now. */
export default async function CampusModulePage({ params, searchParams }: { params: Promise<{ module: string }>; searchParams: Promise<{ v?: string; prog?: string; sem?: string; status?: string; rank?: string; role?: string; pick?: string; area?: string; in?: string; year?: string; block?: string; route?: string; page?: string; dept?: string; stream?: string; sec?: string; month?: string; week?: string; date?: string; drive?: string; q?: string; type?: string; day?: string; exam?: string; all?: string; band?: string; open?: string; only?: string; show?: string; fw?: string; section?: string; blank?: string; student?: string; ledger?: string; r?: string; from?: string; to?: string }> }) {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const mod = moduleByKey((await params).module);
  if (!mod) notFound();
  const access = await campusAccess(ctx.institutionId, ctx.role);
  if (mod.key === "finance" && !access.money) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) return <EmptyState title="Campus OS is not set up for this college" body="This college has no ERP records linked yet." />;

  const sp = await searchParams;
  const viewKey = sp.v;
  const tables = mod.views.filter((v) => !v.href);
  const view = tables.find((v) => v.key === viewKey) ?? tables[0];
  if (!view) notFound();
  const showTable = Boolean(view && !view.planned && !view.custom);
  const [stats, rows] = await Promise.all([
    Promise.all(mod.stats.map(async (s) => ({ label: s.label, value: (await campusQuery<{ v: unknown }>(s.sql, collegeId))[0]?.v }))),
    showTable ? campusQuery<Record<string, unknown>>(view.sql, collegeId) : Promise.resolve([] as Record<string, unknown>[]),
  ]);
  const Icon = mod.icon;

  return (
    <ModuleFrame
      moduleKey={mod.key}
      activeKey={view.key}
      heading={
        <ModuleHero
          tint={mod.key}
          icon={Icon}
          title={mod.label}
          intro={mod.planned ? `${mod.blurb} Not built yet.` : mod.blurb}
          stats={stats.map(({ label, value }) => ({ label, value: value == null ? null : Number(value) }))}
        />
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <LiveRefresh />
        {!view.custom && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-lp-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--m-ink)]">{view.label}</h2>
            {view.action && ctx.kind === "admin" && <Link href={view.action.href} className="o-btn">+ {view.action.label}</Link>}
          </div>
        )}
        {mod.key === "finance" && view.key === "expenses" && (
          <nav aria-label="Expense status" className="flex flex-wrap gap-2">
            {[["", "All"], ["draft", "Raised"], ["submitted", "Waiting for management"], ["approved", "Approved, to be paid"], ["paid", "Paid"], ["rejected", "Rejected"]].map(([k, l]) => (
              <Link key={k} href={`/org/campus/finance?v=expenses${k ? `&status=${k}` : ""}`} className={`rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${(sp.status ?? "") === k ? "border-[var(--m-ink)] bg-[var(--m-ink)] text-[#fff]" : "border-[var(--m-rule)] bg-[#fff] text-[var(--m-muted)] hover:border-[var(--m-accent)] hover:text-[var(--m-ink)]"}`}>{l}</Link>
            ))}
          </nav>
        )}
        {view.custom && mod.key === "results" && view.key !== "exams" ? (
          <ResultsView collegeId={collegeId} view={view.key} sp={sp} />
        ) : view.custom && mod.key === "admissions" ? (
          <AdmissionView collegeId={collegeId} view={view.key} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "students" ? (
          <StudentDirectory collegeId={collegeId} sp={sp} />
        ) : view.custom && mod.key === "community" ? (
          <CommunityView collegeId={collegeId} view={view.key} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "academics" ? (
          <AcademicsView collegeId={collegeId} institutionId={ctx.institutionId} view={view.key} sp={sp} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "attendance" ? (
          <AttendanceView collegeId={collegeId} view={view.key} sp={sp} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "faculty" ? (
          <FacultyView collegeId={collegeId} sp={sp} />
        ) : view.custom && mod.key === "people" ? (
          <PeopleView collegeId={collegeId} view={view.key} canEdit={ctx.kind === "admin"} sp={sp} />
        ) : view.custom && mod.key === "placements" ? (
          <PlacementsView collegeId={collegeId} view={view.key} sp={sp} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "library" ? (
          <LibraryView collegeId={collegeId} view={view.key} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "hostel" ? (
          <HostelView collegeId={collegeId} view={view.key} blockFilter={sp.dept} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "finance" && ["overview", "entry", "vouchers", "ledgers", "trial"].includes(view.key) ? (
          <FinanceView collegeId={collegeId} view={view.key} sp={sp} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "finance" && view.key !== "overview" ? (
          <TallyView collegeId={collegeId} view={view.key} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "transport" ? (
          <TransportView collegeId={collegeId} view={view.key} />
        ) : view.custom && mod.key === "alumni" ? (
          <AlumniNetwork collegeId={collegeId} view={view.key} sp={sp} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "committees" ? (
          <CommitteesView collegeId={collegeId} view={view.key} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "campus-life" ? (
          <CampusLifeView collegeId={collegeId} view={view.key} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "inventory" ? (
          <InventoryView collegeId={collegeId} view={view.key} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "front-desk" ? (
          <FrontDeskView collegeId={collegeId} view={view.key} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "research" ? (
          <ResearchView collegeId={collegeId} view={view.key} sp={sp} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "integrations" ? (
          <IntegrationsView collegeId={collegeId} institutionId={ctx.institutionId} canEdit={ctx.kind === "admin"} />
        ) : view.custom && mod.key === "obe" ? (
          <AccreditationView collegeId={collegeId} view={view.key} sp={sp} />
        ) : view.custom && mod.key === "results" && view.key === "exams" ? (
          <ExamSeason collegeId={collegeId} sp={{ from: sp.date, prog: sp.prog, exam: sp.exam, all: sp.all }} canEdit={false} base="/org/campus/results?v=exams" />
        ) : view.planned ? (
          <Panel title="What this will cover"><ul className="grid gap-2 sm:grid-cols-2">{view.planned.map((f) => <li key={f} className="flex items-center gap-2 font-lp-body text-[14px] text-app-charcoal"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--m-soft)]" />{f}</li>)}</ul></Panel>
        ) : rows.length === 0 ? (
          <EmptyState title={view.empty ?? `No ${view.label.toLowerCase()} yet`} body="Nothing has been recorded here for this college." />
        ) : (
          <DataTable key={mod.key + "/" + view.key} columns={view.columns} rows={rows.map(plain).filter((r) => mod.key !== "finance" || view.key !== "expenses" || !sp.status || r.status === sp.status)} noun="records" />
        )}
      </div>
    </ModuleFrame>
  );
}
