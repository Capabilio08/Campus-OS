import type { Metadata } from "next";
import Link from "next/link";
import { orgPageContext } from "@/lib/org/page";
import { can } from "@/lib/org/roles";
import { outcomeTabs } from "@/lib/org/section-tabs";
import { sameBranch, staffBranchScope } from "@/lib/org/branch-scope";
import { loadElos } from "@/lib/org/roster";
import { inView, parseView, PROGRESS_VIEWS, STRONG_SOLVES, type ProgressView } from "@/lib/org/student-progress";
import { SectionTabs } from "@/components/org/SectionTabs";
import { loadIntegrityReport, REPORT_DAYS, type StudentIntegrity } from "@/lib/integrity/report";
import { INTEGRITY_KINDS, INTEGRITY_LABEL } from "@/lib/integrity/kinds";
import { EmptyState, PageHeader, Panel } from "@/components/org/ui";

export const metadata: Metadata = { title: "Student progress — Campus OS" };

const SHOWN = 100;
const VIEW_LABEL: Record<ProgressView, string> = { all: "All students", quiet: "Not practising", check: "Needs a conversation", strong: "Doing well" };
const VIEW_HELP: Record<ProgressView, string> = {
  all: "Everyone, most exam signals first.",
  quiet: `No correct solve in the last ${REPORT_DAYS} days. A short nudge in class usually helps.`,
  check: "Exam behaviour worth asking about. These are signals, not proof: talk to the student before drawing a conclusion.",
  strong: `${STRONG_SOLVES} or more correct solves and no signals. Good candidates to mentor classmates.`,
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function details(s: StudentIntegrity): string[] {
  return [
    ...INTEGRITY_KINDS.flatMap((k) => (s.counts[k] ? [`${INTEGRITY_LABEL[k]}: ${s.counts[k]}`] : [])),
    ...(s.rapid ? [`Solves that came too fast: ${s.rapid}`] : []),
    ...s.similar.map((m) => `${m.challenge}: matches ${m.with ?? "a student from another college"}`),
  ];
}

export default async function StudentProgressPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = parseView((await searchParams).view);
  const { ctx, service } = await orgPageContext("viewRoster");
  const scope = staffBranchScope(ctx);
  const students = (await loadIntegrityReport(service, ctx.institutionId)).filter((s) => !scope || sameBranch(scope, s.branch));
  const ids = students.map((s) => s.userId);
  const elos = new Map((await Promise.all(Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => loadElos(service, ids.slice(i * 150, (i + 1) * 150))))).flatMap((m) => [...m]));
  const all = students.map((s) => {
    const notes = details(s);
    return { ...s, notes, signals: notes.length, rating: elos.get(s.userId)?.rating ?? null, career: elos.get(s.userId)?.career ?? null };
  });
  const matching = all.filter((r) => inView(r, view));
  const rows = matching.slice(0, SHOWN);

  return (
    <div className="flex flex-col gap-6">
      <SectionTabs label="Outcomes sections" active="/org/integrity" tabs={outcomeTabs(can(ctx, "viewOutcomes"), true)} />
      <PageHeader title="Student progress" subtitle={`How ${scope ? `${scope} students` : "your students"} practised and behaved in exams over the last ${REPORT_DAYS} days.`} />
      <nav aria-label="Show" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {PROGRESS_VIEWS.map((v) => (
          <Link key={v} href={v === "all" ? "/org/integrity" : `/org/integrity?view=${v}`} aria-current={v === view ? "page" : undefined}
            className={`o-card p-4 transition-shadow motion-reduce:transition-none ${v === view ? "outline outline-2 outline-[var(--m-accent)]" : "hover:shadow-md"}`}>
            <span className="block text-[26px] font-extrabold tabular-nums leading-none text-[var(--m-ink)]">{all.filter((r) => inView(r, v)).length}</span>
            <span className="mt-1.5 block text-[13px] font-bold text-[var(--m-muted)]">{VIEW_LABEL[v]}</span>
          </Link>
        ))}
      </nav>
      <p className="max-w-[75ch] text-[13.5px] leading-relaxed text-[var(--m-muted)]">{VIEW_HELP[view]}</p>
      {rows.length === 0 ? (
        <EmptyState title={all.length === 0 ? "No students yet" : "Nobody in this view"} body={all.length === 0 ? "Students appear here once they join your college and branch." : "Pick another view above."} />
      ) : (
        <Panel className="!p-0">
          <ul>
            {rows.map((r) => (
              <li key={r.userId} className="border-b border-[var(--m-rule)]! px-4 py-3 last:border-0">
                <div className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr]">
                  <p className="min-w-0 text-[14px] font-bold text-[var(--m-ink)]">
                    {r.name}
                    <span className="block truncate text-[12px] font-normal text-[var(--m-muted)]">{[r.rollNumber, r.year ? `Year ${r.year}` : null, scope ? null : r.branch, r.career].filter(Boolean).join(", ")}</span>
                  </p>
                  <p className="text-[13px] text-[var(--m-muted)]"><strong className="tabular-nums text-[var(--m-ink)]">{r.rating ?? "Not rated"}</strong>{r.rating !== null && " rating"}</p>
                  <p className="text-[13px] text-[var(--m-muted)]"><strong className="tabular-nums text-[var(--m-ink)]">{r.solved}</strong> solved{r.lastSolvedAt && `, last ${day(r.lastSolvedAt)}`}</p>
                  {r.signals === 0 ? <p className="text-[13px] text-[var(--m-off)]">No signals</p> : (
                    <details className="text-[13px]">
                      <summary className="cursor-pointer font-bold text-[var(--m-accent-ink)]">{r.signals === 1 ? "1 signal" : `${r.signals} signals`}</summary>
                      <ul className="mt-1 space-y-0.5 text-[var(--m-muted)]">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {matching.length > SHOWN && <p className="text-[13px] text-[var(--m-muted)]">Showing {SHOWN} of {matching.length} students.</p>}
    </div>
  );
}
