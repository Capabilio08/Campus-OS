"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Download, FileText, Loader2, NotebookPen, Play, Plus, RotateCcw, SkipForward, Trash2, Send } from "lucide-react";
import { PythonRunner } from "@/lib/arena-runtime/client/python-runner";
import type { MlContent } from "@/lib/workplace/ml/tickets";
import { useDraft, type ToolProps } from "./useDraft";
import { profileCsv } from "@/lib/workplace/ml/profile";
import { selfCheck, selfCheckNumbers, trainingShare, type SelfCheck } from "@/lib/workplace/ml/self-check";
import { addRun, lastLine, type Run } from "@/lib/workplace/ml/runs";

const PACKAGES = ["numpy", "pandas", "scikit-learn"];
const CELL_TIMEOUT_MS = 60_000;
const MAX_CELLS = 12;
const FIELD = "mt-1.5 w-full rounded-lg border border-app-border bg-white px-3 py-2 font-lp-body text-[13.5px] font-normal text-app-charcoal outline-none focus:ring-2 focus:ring-app-charcoal/15";
const JUP = { "--jp-line": "#cfcfcf", "--jp-cell": "#f7f7f7", "--jp-in": "#303f9f", "--jp-out": "#d84315", "--jp-active": "#42a5f5", "--jp-ink": "#212121" } as React.CSSProperties;

type CellOutput = { n: number; text: string; failed: boolean };

/**
 * A notebook that runs Python in the browser, laid out like Jupyter: code cells with In [n] prompts, the output under each cell, Shift+Enter to run and move
 * on, and a kernel whose variables persist from cell to cell. Nothing here is graded as code: what is submitted is the `predictions` list or the numbers,
 * and the server checks them against answers it never sent to this page.
 */
export function MlTool({ attemptId, content, closed, submitting, onSubmit }: ToolProps<MlContent>) {
  const [cells, setCells] = useDraft<string[]>(attemptId, "cells", [content.starter]);
  const [answers, setAnswers] = useDraft<Record<string, string>>(attemptId, "answers", {});
  const [note, setNote] = useDraft<string>(attemptId, "note", "");
  const predicts = content.kind === "predict" || content.kind === "regress";
  const toNumber = content.kind === "regress" ? "float" : "int";
  const [outputs, setOutputs] = useState<Record<number, CellOutput>>({});
  const [active, setActive] = useState(0);
  const [counter, setCounter] = useState(0);
  const [kernelUp, setKernelUp] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "running">("idle");
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<SelfCheck[] | null>(null);
  const [runs, setRuns] = useState<Run[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem(`ws-draft:${attemptId}:runs`) ?? "[]") as Run[];
    } catch {
      return [];
    }
  });
  /** the open editor tab: the notebook, or one of the ticket's files */
  const [tab, setTab] = useState<string>("notebook");
  const runner = useRef<PythonRunner | null>(null);
  const code = cells.join("\n\n");

  useEffect(() => () => runner.current?.stop(), []);

  async function ensureRunner(): Promise<PythonRunner> {
    if (runner.current?.isRunning) return runner.current;
    setStatus("loading");
    const r = new PythonRunner(PACKAGES, content.files, CELL_TIMEOUT_MS);
    await r.start();
    // library deprecation notices are noise for a fresher: they are not part of what the task is about
    await r.run("import warnings\nwarnings.filterwarnings(\"ignore\")");
    runner.current = r;
    setKernelUp(true);
    return r;
  }

  /** Runs one cell in the shared kernel. Returns false when the cell failed, so Run all can stop where Jupyter would. */
  async function runCell(i: number, n: number): Promise<boolean> {
    const r = await ensureRunner();
    setStatus("running");
    const res = await r.run(cells[i]);
    const text = [res.stdout, res.error].filter(Boolean).join("\n");
    setOutputs((o) => ({ ...o, [i]: { n, text: text || "", failed: Boolean(res.error) } }));
    return !res.error;
  }

  async function run(indices: number[]) {
    if (status !== "idle") return;
    setError(null);
    let n = counter;
    try {
      for (const i of indices) {
        n += 1;
        setCounter(n);
        if (!(await runCell(i, n))) break;
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStatus("idle");
    }
  }

  function restart() {
    runner.current?.stop();
    runner.current = null;
    setKernelUp(false);
    setOutputs({});
    setCounter(0);
    setError(null);
    setStatus("idle");
  }

  function edit(i: number, value: string) {
    setCells(cells.map((c, j) => (j === i ? value : c)));
  }

  function onCellKey(e: KeyboardEvent<HTMLTextAreaElement>, i: number) {
    if (e.key === "Enter" && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      run([i]);
      if (e.shiftKey) setActive(Math.min(i + 1, cells.length - 1));
    } else if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      const el = e.currentTarget;
      const { selectionStart: s, selectionEnd: end } = el;
      edit(i, cells[i].slice(0, s) + "    " + cells[i].slice(end));
      requestAnimationFrame(() => el.setSelectionRange(s + 4, s + 4));
    }
  }

  /** Remembers what was tried and what it printed, on this device. */
  function track(printed: string, predictions: number[] | null) {
    const ones = predictions?.length ? predictions.filter((p) => p === 1).length / predictions.length : null;
    setRuns((current) => {
      const next = addRun(current, { at: new Date().toISOString(), cells, result: lastLine(printed), ones });
      try {
        window.localStorage.setItem(`ws-draft:${attemptId}:runs`, JSON.stringify(next));
      } catch {
        // storage unavailable: the list lasts for this visit only
      }
      return next;
    });
  }

  /** Runs the notebook and reviews the learner's own list. Nothing is sent and no try is used. */
  async function checkWork() {
    setError(null);
    setChecks(null);
    try {
      const r = await ensureRunner();
      setStatus("running");
      const res = await r.run(code);
      if (res.error) return setError(`Your code stopped with an error, fix it first:\n${res.error}`);
      const exported = await r.run(`import json as _json\n_check = _json.dumps([${toNumber}(x) for x in predictions])`);
      const raw = exported.error ? null : await r.value("_check");
      const list = raw ? (JSON.parse(raw) as number[]) : null;
      track(res.stdout ?? "", list);
      setChecks(content.kind === "regress" ? selfCheckNumbers(list, content.expectedPredictions ?? 0) : selfCheck(list, content.expectedPredictions ?? 0, trainingShare(content.files, profileCsv)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStatus("idle");
    }
  }

  /**
   * Submit always counts. Code that fails, or no usable `predictions`, is sent as no predictions and scored as it stands. The one exception is Python
   * itself failing to start: that is our fault, so nothing is sent and nothing is scored.
   */
  async function submitPredictions() {
    setError(null);
    try {
      const r = await ensureRunner();
      setStatus("running");
      let predictions: number[] = [];
      try {
        const res = await r.run(code);
        const exported = res.error ? null : await r.run(`import json as _json\n_submission = _json.dumps([${toNumber}(x) for x in predictions])`);
        const raw = exported && !exported.error ? await r.value("_submission") : null;
        predictions = raw ? (JSON.parse(raw) as number[]) : [];
      } catch {
        predictions = []; // the learner's code ran too long or broke the kernel
      }
      onSubmit({ predictions, code });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStatus("idle");
    }
  }

  const busy = status !== "idle";
  const file = content.files.find((f) => f.name === tab);
  const isDoc = file ? !file.name.endsWith(".csv") : false;
  const data = file && !isDoc ? profileCsv(file.text) : null;
  const num = (n: number | undefined) => (n === undefined ? "" : String(Math.round(n * 100) / 100));
  const TOOL = "flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[12.5px] font-semibold hover:bg-[#eceff1] disabled:opacity-40";
  const SIDE = "flex w-full items-center gap-2 px-3 py-1.5 text-left font-lp-mono text-[12px]";
  const kernel = status === "loading" ? "Starting Python…" : status === "running" ? "Busy" : kernelUp ? "Idle" : "Not started";

  return (
    <div style={JUP} className="flex min-h-[560px] flex-1 flex-col overflow-hidden rounded-lg border border-[var(--jp-line)]! bg-white text-[var(--jp-ink)]">
      <div className="flex flex-wrap items-center gap-1 border-b border-[var(--jp-line)]! bg-[#fafafa] px-2 py-1" role="toolbar" aria-label="Notebook actions">
        {!closed && (
          <>
            <button type="button" className={TOOL} title="Add a code cell below" disabled={cells.length >= MAX_CELLS} onClick={() => { setTab("notebook"); setCells([...cells.slice(0, active + 1), "", ...cells.slice(active + 1)]); setActive(active + 1); }}><Plus size={14} aria-hidden /> Cell</button>
            <button type="button" className={TOOL} title="Run this cell (Shift+Enter)" disabled={busy} onClick={() => run([active])}>{busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Play size={14} aria-hidden />} Run</button>
            <button type="button" className={TOOL} title="Run every cell from the top" disabled={busy} onClick={() => run(cells.map((_, i) => i))}><SkipForward size={14} aria-hidden /> Run all</button>
            <button type="button" className={TOOL} title="Restart the kernel: variables are cleared" onClick={restart}><RotateCcw size={14} aria-hidden /> Restart</button>
            <span className="ml-auto text-[12px] text-[#616161]">{content.maxSubmissions} tries</span>
            {predicts && <button type="button" className={`${TOOL} border border-[var(--jp-line)]!`} onClick={() => void checkWork()} disabled={submitting || busy}>Check my work</button>}
            <button type="button" onClick={() => (predicts ? submitPredictions() : onSubmit({ answers, code, ...(content.note ? { note } : {}) }))} disabled={submitting || busy} className="inline-flex items-center gap-1.5 rounded-md bg-app-charcoal px-4 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-50">
              {submitting ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Send size={14} aria-hidden />} Submit
            </button>
          </>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav aria-label="Files" className="shrink-0 border-b border-[var(--jp-line)]! bg-[#f7f7f7] py-2 md:w-[180px] md:border-b-0 md:border-r">
          <p className="px-3 pb-1 text-[11px] font-bold text-[#616161]">FILES</p>
          {["notebook", ...content.files.map((f) => f.name), ...(predicts ? ["runs"] : [])].map((name) => (
            <button key={name} type="button" aria-current={tab === name || undefined} onClick={() => setTab(name)} className={`${SIDE} ${tab === name ? "bg-[#e3f2fd] font-bold" : "hover:bg-[#eeeeee]"}`}>
              {name === "notebook" ? <NotebookPen size={13} aria-hidden /> : name === "runs" ? <RotateCcw size={13} aria-hidden /> : <FileText size={13} aria-hidden />}{name === "notebook" ? "notebook.ipynb" : name === "runs" ? `Runs (${runs.length})` : name}
            </button>
          ))}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          {error && <p role="alert" className="whitespace-pre-wrap border-b border-[var(--jp-line)]! bg-[#fdecea] px-4 py-2 text-[13px] text-[#b71c1c]">{error}</p>}
          {tab === "runs" ? (
            <section aria-label="Your experiment runs" className="min-h-0 flex-1 overflow-auto p-3 text-[12.5px]">
              {runs.length === 0 ? <p className="text-[#616161]">Each time you press Check my work, the run is listed here with what it printed. Print a validation score to compare your attempts.</p> : (
                <table className="w-full border-collapse font-lp-mono text-[12px]">
                  <thead className="text-left"><tr>{["Run", "Time", "Last line printed", "Share of 1s", ""].map((h) => <th key={h} className="border-b border-[var(--jp-line)]! px-2 py-1">{h}</th>)}</tr></thead>
                  <tbody>{runs.map((r) => (
                    <tr key={r.n} className="even:bg-[#fafafa]">
                      <td className="px-2 py-1.5 font-bold">#{r.n}</td>
                      <td className="px-2 py-1.5">{new Date(r.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</td>
                      <td className="px-2 py-1.5">{r.result || <span className="text-[#616161]">nothing printed</span>}</td>
                      <td className="px-2 py-1.5">{r.ones === null ? "no predictions" : `${Math.round(r.ones * 100)}%`}</td>
                      <td className="px-2 py-1.5 text-right">{!closed && <button type="button" className="font-bold underline" onClick={() => { setCells(r.cells); setOutputs({}); setActive(0); setTab("notebook"); }}>Restore this code</button>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </section>
          ) : file && isDoc ? (
            <section aria-label={file.name} className="min-h-0 flex-1 overflow-auto p-4">
              <pre className="whitespace-pre-wrap font-lp-mono text-[12.5px] leading-[1.6]">{file.text}</pre>
            </section>
          ) : file && data ? (
            <section aria-label={`Data in ${file.name}`} className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center gap-4 px-3 py-2 text-[12px]">
                <strong>{data.rows.length} rows × {data.columns.length} columns</strong>
                <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(file.text)}`} download={file.name} className="flex items-center gap-1 font-bold underline"><Download size={12} aria-hidden />Download</a>
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                <table className="w-full border-collapse font-lp-mono text-[12px]">
                  <thead className="sticky top-0 bg-[#f7f7f7] text-left align-top">
                    <tr>{data.columns.map((c) => (
                      <th key={c.name} className="border-b border-r border-[var(--jp-line)]! px-2.5 py-1.5">
                        {c.name}
                        <span className="block font-normal text-[#616161]">{c.kind === "number" ? `${num(c.min)} to ${num(c.max)}` : `${c.distinct} different`}</span>
                        <span className={`block font-normal ${c.missing ? "text-[#b71c1c]" : "text-[#616161]"}`}>{c.missing} missing</span>
                      </th>
                    ))}</tr>
                  </thead>
                  <tbody>{data.rows.slice(0, 200).map((r, i) => (
                    <tr key={i} className="even:bg-[#fafafa]">{data.columns.map((c, j) => <td key={c.name} className="whitespace-nowrap border-r border-[var(--jp-line)]! px-2.5 py-1">{r[j] || <span className="text-[#b71c1c]">empty</span>}</td>)}</tr>
                  ))}</tbody>
                </table>
                {data.rows.length > 200 && <p className="px-3 py-1.5 text-[11.5px] text-[#616161]">First 200 rows shown.</p>}
              </div>
            </section>
          ) : (
        <ol className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-4">
          {cells.map((src, i) => {
            const out = outputs[i];
            return (
              <li key={i} className="flex gap-2" onFocusCapture={() => setActive(i)}>
                <span className="w-[62px] shrink-0 pt-2 text-right font-lp-mono text-[11.5px] text-[var(--jp-in)]" aria-hidden>
                  In&nbsp;[{out && out.n ? out.n : " "}]:
                </span>
                <div className="min-w-0 flex-1">
                  <div className={`flex rounded-sm border bg-[var(--jp-cell)] ${active === i ? "border-[var(--jp-active)] shadow-[inset_3px_0_0_var(--jp-active)]" : "border-[var(--jp-line)]"}`}>
                    <textarea
                      value={src}
                      onChange={(e) => edit(i, e.target.value)}
                      onKeyDown={(e) => onCellKey(e, i)}
                      rows={Math.min(18, Math.max(3, src.split("\n").length + 1))}
                      spellCheck={false}
                      wrap="off"
                      aria-label={`Code cell ${i + 1}`}
                      disabled={closed}
                      className="block w-full resize-y overflow-auto bg-transparent px-3 py-2 font-lp-mono text-[13px] leading-[1.55] outline-none [font-variant-ligatures:none] disabled:opacity-60"
                    />
                    {!closed && cells.length > 1 && (
                      <button type="button" aria-label={`Delete cell ${i + 1}`} onClick={() => { setCells(cells.filter((_, j) => j !== i)); setOutputs({}); setActive(Math.max(0, i - 1)); }} className="self-start p-2 text-[#9e9e9e] hover:text-[var(--jp-out)]">
                        <Trash2 size={13} aria-hidden />
                      </button>
                    )}
                  </div>
                  {out && out.text !== "" && (
                    <div className="mt-1 flex gap-2">
                      <pre className={`max-h-[260px] min-w-0 flex-1 overflow-auto whitespace-pre-wrap px-3 py-1.5 font-lp-mono text-[12.5px] ${out.failed ? "bg-[#fdecea] text-[#b71c1c]" : ""}`}>{out.text}</pre>
                    </div>
                  )}
                  {out && out.text === "" && <p className="mt-1 px-3 font-lp-mono text-[11.5px] text-[#9e9e9e]">(no output)</p>}
                </div>
              </li>
            );
          })}
        </ol>
          )}

          {checks && (
            <ul role="status" aria-label="Your work, checked" className="border-t border-[var(--jp-line)]! bg-[#fafafa] px-4 py-2 text-[12.5px]">
              {checks.map((c) => <li key={c.label}><strong className={c.ok ? "text-[#17784a]" : "text-[#b71c1c]"}>{c.ok ? "✓" : "!"}</strong> {c.label} <span className="text-[#616161]">({c.detail})</span></li>)}
              <li className="text-[#616161]">These checks do not tell you whether the predictions are right.</li>
            </ul>
          )}
          {content.kind === "numbers" && (
            <section aria-label="Your findings" className="max-h-[46%] overflow-y-auto border-t border-[var(--jp-line)]! bg-[#fafafa] px-4 py-3">
              <div className="grid gap-3 md:grid-cols-2">
                {content.fields.map((f) => f.options ? (
                  <fieldset key={f.key} className="font-lp-body text-[12.5px] font-semibold text-app-charcoal md:col-span-2">
                    <legend>{f.label}</legend>
                    {f.help && <span className="block text-[11.5px] font-normal text-app-muted">{f.help}</span>}
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {f.options.map((label, i) => (
                        <label key={label} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px] font-normal ${answers[f.key] === String(i) ? "border-app-charcoal bg-white font-semibold" : "border-app-border bg-white"} ${closed ? "opacity-60" : ""}`}>
                          <input type="radio" name={f.key} value={i} checked={answers[f.key] === String(i)} onChange={() => setAnswers({ ...answers, [f.key]: String(i) })} disabled={closed} />
                          {label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : (
                  <label key={f.key} className="block font-lp-body text-[12.5px] font-semibold text-app-charcoal">
                    {f.label}
                    {f.help && <span className="block text-[11.5px] font-normal text-app-muted">{f.help}</span>}
                    <input value={answers[f.key] ?? ""} onChange={(e) => setAnswers({ ...answers, [f.key]: e.target.value })} disabled={closed} inputMode="decimal" maxLength={40} className={FIELD} />
                  </label>
                ))}
              </div>
              {content.note && (
                <label className="mt-3 block font-lp-body text-[12.5px] font-semibold text-app-charcoal">
                  Your message to {content.note.to}
                  <span className="block text-[11.5px] font-normal text-app-muted">Two to four sentences, written for someone who will not open your notebook: the key figures, what they mean, and what you recommend next.</span>
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} disabled={closed} rows={4} maxLength={1200} className={`${FIELD} resize-y`} />
                </label>
              )}
            </section>
          )}
        </div>
      </div>

      <footer className="flex flex-wrap items-center gap-3 border-t border-[var(--jp-line)]! bg-[#fafafa] px-3 py-1 text-[11.5px] text-[#616161]">
        <span className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${status === "idle" ? (kernelUp ? "bg-[#43a047]" : "bg-[#bdbdbd]") : "bg-[#fb8c00]"}`} aria-hidden />Python 3 · {kernel}</span>
        {status === "loading" && <span>The first start downloads Python, which can take a minute.</span>}
        <span className="ml-auto">{content.kind === "regress" ? "Submit sends your `predictions` list: one number for each row of test.csv." : content.kind === "predict" ? "Submit sends your `predictions` list: 0 or 1 for each row of test.csv." : content.note ? "Answer every question, write your message, then Submit." : "Answer every question, then Submit."}</span>
      </footer>
    </div>
  );
}
