"use client";

import { useState, type KeyboardEvent } from "react";
import { ChevronDown, Loader2, Play, Send, Table2 } from "lucide-react";
import type { SqlResult } from "@/lib/arena-workstations/engines/sql-runner";
import type { InvestigationContent } from "@/lib/arena-workstations/tools/investigation";
import type { AnswerField } from "@/lib/workplace/investigate/types";
import { ResultView } from "./ResultView";
import { SIDE_ITEM, SUBMIT, WorkbenchFrame } from "./WorkbenchFrame";
import { useDraft, type ToolProps } from "./useDraft";

const STARTER = "-- Explore the company's data. Nothing here is graded; run as many queries as you like (Ctrl/⌘ + Enter).\n-- Your findings below are what gets graded.\n\n";
const FIELD = "mt-1.5 w-full rounded-lg border border-[#cfcfcf]! bg-white px-3 py-2 font-lp-body text-[13.5px] font-normal text-app-charcoal outline-none focus:ring-2 focus:ring-app-charcoal/15";

function Field({ field, value, onChange, disabled }: { field: AnswerField; value: string; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <label className="block font-lp-body text-[13px] font-semibold text-app-charcoal">
      {field.label}
      {field.help && <span className="mt-0.5 block text-[12px] font-normal text-app-muted">{field.help}</span>}
      {field.type === "choice" ? (
        <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={FIELD}>
          <option value="">Choose…</option>
          {field.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : (
        <span className="relative block">
          {field.type === "number" && field.unit && <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 mt-0.5 -translate-y-1/2 text-[13.5px] text-app-muted">{field.unit}</span>}
          <input value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} inputMode={field.type === "number" ? "decimal" : "text"} maxLength={200} placeholder={field.type === "text" ? field.placeholder : "0.00"} className={`${FIELD} ${field.type === "number" && field.unit ? "pl-7" : ""}`} />
        </span>
      )}
    </label>
  );
}

/** Investigate the company's data with SQL, then report what you found. The data is explored freely; only the findings are graded. */
export function InvestigationTool({ attemptId, content, closed, submitting, onSubmit }: ToolProps<InvestigationContent>) {
  const [query, setQuery] = useDraft(attemptId, "query", STARTER);
  const [answers, setAnswers] = useDraft<Record<string, string>>(attemptId, "answers", {});
  const [note, setNote] = useDraft(attemptId, "note", "");
  const [result, setResult] = useState<SqlResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openTable, setOpenTable] = useState<string | null>(content.tables[0]?.name ?? null);

  async function run(sql = query) {
    if (!sql.trim() || running) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/arena/domain/attempts/${attemptId}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: sql }) });
      const data = await res.json();
      if (!res.ok && !("columns" in data)) setError(data.error ?? "Could not run the query.");
      else setResult(data);
    } catch {
      setError("Could not reach the query engine, check your connection.");
    } finally {
      setRunning(false);
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      run();
    }
  }



  return (
    <WorkbenchFrame
      toolbar={
        !closed && (
          <>
            <button type="button" onClick={() => run()} disabled={running || !query.trim()} className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12.5px] font-semibold hover:bg-[#eceff1] disabled:opacity-40">
              {running ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Play size={14} aria-hidden />} Run query
            </button>
            <button type="button" onClick={() => onSubmit({ answers, note: note.trim() || undefined })} disabled={submitting} className={SUBMIT}>
              {submitting ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Send size={14} aria-hidden />} Submit findings
            </button>
          </>
        )
      }
      explorerLabel="The company's data"
      explorer={content.tables.map((t) => {
        const open = openTable === t.name;
        return (
          <div key={t.name}>
            <button type="button" aria-expanded={open} onClick={() => setOpenTable(open ? null : t.name)} className={`${SIDE_ITEM} justify-between ${open ? "bg-[#e3f2fd] font-bold" : "hover:bg-[#eeeeee]"}`}>
              <span className="flex items-center gap-2"><Table2 size={13} aria-hidden />{t.name}</span>
              <span className="flex items-center gap-1 font-normal text-[#616161]">{t.rows.length}<ChevronDown size={13} className={open ? "rotate-180" : ""} aria-hidden /></span>
            </button>
            {open && (
              <div className="px-3 pb-2 pl-8 pt-1">
                {t.columns.map((c) => <p key={c.name} title={c.description} className="flex justify-between gap-2 font-lp-mono text-[11px]"><span>{c.name}</span><span className="text-[#616161]">{c.type}</span></p>)}
                <button type="button" onClick={() => { const sql = `SELECT * FROM ${t.name} LIMIT 20;`; setQuery(sql); run(sql); }} className="mt-1.5 font-lp-mono text-[11px] font-semibold text-app-blue hover:underline">Preview 20 rows</button>
              </div>
            )}
          </div>
        );
      })}
      panelTitle={content.kind === "incident" ? "Your incident report" : "Your findings"}
      panel={
        <>
          {content.fields.map((f) => <Field key={f.key} field={f} value={answers[f.key] ?? ""} onChange={(v) => setAnswers({ ...answers, [f.key]: v })} disabled={closed} />)}
          {!closed && (
            <label className="block font-lp-body text-[12px] font-semibold text-app-charcoal">
              Note to the requester{" "}
              <span className="font-normal text-app-muted">{content.noteRequired ? "(required: 2 to 4 sentences with the key figure, where it is, and what you would do next)" : "(optional: how you found it, what you would do next)"}</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={5} maxLength={2000} className={FIELD} aria-required={content.noteRequired} />
            </label>
          )}
        </>
      }
      status="Ctrl/⌘ + Enter runs the query. Exploring is free; only your findings are graded, and you can submit again if one is wrong."
    >
      <div className="bg-[#161616]">
        <p className="border-b border-[#2a2a2a]! px-4 py-1.5 font-lp-mono text-[11px] text-white/50">explore.sql</p>
        <textarea value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} spellCheck={false} wrap="off" aria-label="SQL editor" disabled={closed} className="block h-[200px] w-full resize-y overflow-auto bg-transparent px-4 py-3 font-lp-mono text-[13px] leading-[1.6] text-[#e8e8e8] caret-app-orange outline-none disabled:opacity-60" />
      </div>
      {error && <p role="alert" className="bg-app-rose-container px-4 py-2 font-lp-body text-[13px] text-app-rose">{error}</p>}
      <section aria-label="Result" className="min-w-0 flex-1 p-3">
        {result ? <ResultView result={result} /> : <p className="font-lp-body text-[12.5px] text-app-muted">Run a query to look at the data.</p>}
      </section>
    </WorkbenchFrame>
  );
}
