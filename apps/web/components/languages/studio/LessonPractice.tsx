"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { CheckCircle2, ClipboardList, Loader2, Play, Send, XCircle } from "lucide-react";
import { CodeEditor } from "@/components/skillstudio/learn/CodeEditor";
import { Table } from "@/components/languages/ModuleTest";
import type { Dataset } from "@/lib/arena-workstations/engines/dataset";
import { PREVIEW_SANDBOX_CSP, buildPreviewDoc } from "@/lib/playground/playground";
import { PRACTICE_PASSES_NEEDED } from "@/lib/languages/practice-rules";
import type { StepState } from "@/lib/languages/step-proof";

type Task = { kind: "sql"; title: string; statement: string; mode: "query" | "script"; tables: Dataset[]; starter: string; ordered: boolean } | { kind: "html"; title: string; statement: string; starter: string; requirements: string[] };
type Cells = (string | number | null)[][];
type PageRow = { index: number; text: string; passed: boolean };
type Row = { index: number; passed: boolean; hidden: boolean; message?: string; expected?: { columns: string[]; rows: Cells }; actual?: { columns: string[]; rows: Cells } };
type Load = { s: "loading" } | { s: "none" } | { s: "error" } | { s: "ready"; tasks: Task[]; passed: number[] };
type Outcome = { kind: "run" | "submit"; passed: boolean; rows: Row[]; pages: PageRow[]; note: string | null } | { message: string } | null;
const LEVEL = ["Easy", "Medium", "Hard"];

/** The graded practice for a SQL or HTML lesson: three tasks, easy to hard. SQL is checked on the shown rows and on rows the student cannot see; a page is checked against its requirements. The server records the passes. */
export function LessonPractice({ track, lessonKey, step, onStep }: { track: string; lessonKey: string; step?: StepState; onStep?: (s: StepState) => void }) {
  const [load, setLoad] = useState<Load>({ s: "loading" });
  const [at, setAt] = useState(0);
  const [codes, setCodes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<"run" | "submit" | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/languages/practice?track=${encodeURIComponent(track)}&lesson=${encodeURIComponent(lessonKey)}`)
      .then((r) => r.json().then((b) => ({ ok: r.ok, b })))
      .then(({ ok, b }) => { if (!cancelled) setLoad(!ok ? { s: "error" } : b.status === "ready" ? { s: "ready", tasks: b.tasks, passed: b.passed } : { s: "none" }); })
      .catch(() => { if (!cancelled) setLoad({ s: "error" }); });
    return () => { cancelled = true; };
  }, [track, lessonKey]);

  if (load.s === "loading") return <p role="status" className="flex items-center gap-2 px-1 py-4 text-[14px] text-[var(--m-muted)]"><Loader2 size={15} aria-hidden className="animate-spin" />Getting the practice tasks…</p>;
  if (load.s !== "ready") return <p role="alert" className="rounded-2xl bg-[var(--m-ground)] p-4 text-[14.5px] text-[var(--m-ink)]">{load.s === "error" ? "The practice tasks could not be loaded. Reload the page to try again." : "There are no practice tasks here yet."}</p>;

  const task = load.tasks[at];
  const code = codes[at] ?? task.starter;
  const passedSet = new Set(load.passed);
  const need = Math.min(PRACTICE_PASSES_NEEDED, load.tasks.length);

  async function send(action: "run" | "submit") {
    setBusy(action); setOutcome(null);
    try {
      const res = await fetch("/api/languages/practice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ track, lesson: lessonKey, task: at, action, code }) });
      const body = (await res.json().catch(() => ({}))) as { passed?: boolean; results?: (Row | PageRow)[]; note?: string | null; error?: string; step?: StepState | null };
      if (!res.ok) { setOutcome({ message: typeof body.error === "string" ? body.error : "That did not work. Try again." }); return; }
      const res2 = body.results ?? [];
      setOutcome({ kind: action, passed: Boolean(body.passed), rows: task.kind === "sql" ? (res2 as Row[]) : [], pages: task.kind === "html" ? (res2 as PageRow[]) : [], note: body.note ?? null });
      if (action === "submit" && body.passed) setLoad((l) => (l.s === "ready" ? { ...l, passed: [...new Set([...l.passed, at])] } : l));
      if (body.step) onStep?.(body.step);
    } catch { setOutcome({ message: "Could not reach the checker. Check your connection and try again." }); } finally { setBusy(null); }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Choose a practice task">
        {load.tasks.map((_, i) => (
          <button key={i} type="button" onClick={() => { setAt(i); setOutcome(null); }} aria-pressed={i === at} className={clsx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-bold", i === at ? "bg-[var(--m-ink)] text-white" : "border border-[var(--m-rule)] text-[var(--m-ink)]")}>
            {passedSet.has(i) && <CheckCircle2 size={13} aria-label="Passed" />}{LEVEL[i] ?? `Task ${i + 1}`}
          </button>
        ))}
        <span className="ss-num ml-auto text-[12.5px] font-bold text-[var(--m-muted)]">{step ? `${Math.min(passedSet.size, need)}/${need} passed to finish` : `${passedSet.size}/${load.tasks.length} solved`}</span>
      </div>
      <div className="flex gap-3 rounded-2xl bg-[var(--m-ground)] p-4">
        <ClipboardList size={20} aria-hidden className="mt-0.5 shrink-0 text-[var(--m-accent-ink)]" />
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-[var(--m-ink)]">{LEVEL[at]}: {task.title}</p>
          <p className="mt-1 whitespace-pre-line text-[14.5px] leading-relaxed text-[var(--m-ink)]">{task.statement}</p>
          {task.kind === "sql" && <p className="mt-2 text-[13px] text-[var(--m-muted)]">{task.mode === "script" ? "Write the statements, separated by semicolons. They are checked by looking at the database they leave behind." : task.ordered ? "Write one SELECT. The order of the rows counts." : "Write one SELECT. The order of the rows does not count."}</p>}
          {task.kind === "html" && (
            <ul className="mt-2 flex flex-col gap-1.5">
              {task.requirements.map((text, i) => {
                const r = outcome && "pages" in outcome ? outcome.pages.find((x) => x.index === i) : undefined;
                return (
                  <li key={i} className="flex items-start gap-2 text-[13.5px]">
                    <span aria-hidden className="mt-0.5 shrink-0">{r ? (r.passed ? <CheckCircle2 size={15} className="text-[#17784a]" /> : <XCircle size={15} className="text-[#b91c1c]" />) : <span className="block h-[15px] w-[15px] rounded-full border border-[var(--m-rule)]" />}</span>
                    <span>{text}<span className="sr-only">{r ? (r.passed ? " (met)" : " (not met)") : " (not checked yet)"}</span></span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      {task.kind === "sql" && <div className="grid gap-3 md:grid-cols-2">{task.tables.map((t) => <Table key={t.name} caption={`Table ${t.name}`} columns={t.columns.map((c) => c.name)} rows={t.rows.slice(0, 8)} />)}</div>}
      <CodeEditor value={code} onChange={(v) => setCodes((c) => ({ ...c, [at]: v }))} onRun={() => void send("run")} label={task.kind === "sql" ? `Your SQL for ${task.title}` : `Your page for ${task.title}`} minRows={task.kind === "sql" ? 8 : 14} maxRows={task.kind === "sql" ? 18 : 26} />
      {task.kind === "html" && (
        <div className="overflow-hidden rounded-lg border border-[var(--m-rule)] bg-white">
          <p className="border-b border-[var(--m-rule)] px-3 py-1.5 text-[12px] font-bold uppercase tracking-wide text-[var(--m-muted)]">Preview</p>
          {/* the student's page runs in its own sandbox: it can run script but cannot reach this site, its cookies or the network */}
          <iframe title="Preview of your page" sandbox="allow-scripts" srcDoc={buildPreviewDoc("html", code)} data-csp={PREVIEW_SANDBOX_CSP} className="h-[220px] w-full bg-white" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void send("run")} disabled={busy !== null || code.trim() === ""} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--m-rule)] px-4 py-2 text-[13.5px] font-bold disabled:opacity-50">{busy === "run" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Play size={14} aria-hidden />}{task.kind === "sql" ? "Run on the shown rows" : "Check my page"}</button>
        <button type="button" onClick={() => void send("submit")} disabled={busy !== null || code.trim() === ""} className="inline-flex items-center gap-1.5 rounded-lg bg-[#17784a] px-4 py-2 text-[13.5px] font-bold text-white disabled:opacity-50">{busy === "submit" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Send size={14} aria-hidden />}Submit for checking</button>
      </div>
      {passedSet.has(at) && !outcome && <p role="status" className="flex items-center gap-2 text-[14.5px] font-bold text-[#0f5132]"><CheckCircle2 size={16} aria-hidden />You passed this task.{step?.complete ? " This step is complete." : ""}</p>}
      {outcome && "message" in outcome && <p role="alert" className="text-[14px] font-semibold text-red-700">{outcome.message}</p>}
      {outcome && "rows" in outcome && (
        <div role="status" className="flex flex-col gap-3">
          {outcome.kind === "submit" && task.kind === "sql" && <p className="flex items-center gap-2 text-[15px] font-bold" style={{ color: outcome.passed ? "#17784a" : "#b91c1c" }}>{outcome.passed ? <CheckCircle2 size={18} aria-hidden /> : <XCircle size={18} aria-hidden />}{outcome.passed ? `Every check passed.${step?.complete ? " This step is complete." : ""}` : `${outcome.rows.filter((r) => r.passed).length} of ${outcome.rows.length} checks passed.`}</p>}
          {task.kind === "html" && <p className="flex items-center gap-2 text-[15px] font-bold" style={{ color: outcome.pages.every((r) => r.passed) ? "#17784a" : "#b91c1c" }}>{outcome.pages.every((r) => r.passed) ? <CheckCircle2 size={18} aria-hidden /> : <XCircle size={18} aria-hidden />}{outcome.pages.filter((r) => r.passed).length} of {outcome.pages.length} requirements met.{outcome.passed && outcome.kind === "submit" && step?.complete ? " This step is complete." : ""}{outcome.note ? ` ${outcome.note}` : ""}</p>}
          {outcome.rows.map((r) => (
            <div key={r.index} className="flex flex-col gap-2 rounded-xl border border-[var(--m-rule)] p-3 text-[13px]">
              <p className="flex items-center gap-1.5 font-bold" style={{ color: r.passed ? "#17784a" : "#b91c1c" }}>{r.passed ? <CheckCircle2 size={14} aria-hidden /> : <XCircle size={14} aria-hidden />}{r.hidden ? `Hidden check ${r.index}` : "On the rows shown"} {r.passed ? "passed" : "failed"}</p>
              {r.message && <p className="text-[var(--m-ink)]">{r.message}</p>}
              {!r.passed && r.expected && <Table caption="Expected" columns={r.expected.columns} rows={r.expected.rows} />}
              {!r.passed && r.actual && <Table caption="Yours" columns={r.actual.columns} rows={r.actual.rows} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
