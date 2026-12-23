"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import type { AttemptResult, PublicQuestion } from "@/lib/staff/module-assessment";

type Phase = { name: "intro" } | { name: "running"; attemptId: string; attemptNo: number; passMark: number; questions: PublicQuestion[] } | { name: "done"; result: AttemptResult };

async function call(endpoint: string, body: unknown): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }> {
  const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => null)) as (Record<string, unknown> & { error?: string }) | null;
  return res.ok ? { ok: true, data: json ?? {} } : { ok: false, error: json?.error ?? "Something went wrong." };
}

/** The assessment, one question at a time. The server holds the answers, grades once, and decides pass or fail. */
export function ModuleAssessmentRunner({ endpoint, target, moduleHref, passMark, nextHref }: { endpoint: string; /** what the start call names: a unit or a track module */ target: Record<string, string>; moduleHref: string; passMark: number; nextHref: string | null }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ name: "intro" });
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    const r = await call(endpoint, { action: "start", ...target });
    setBusy(false);
    if (!r.ok) return setError(r.error ?? null);
    const d = r.data as { attemptId: string; attemptNo: number; passMark: number; questions: PublicQuestion[] };
    setIndex(0);
    setAnswers({});
    setPhase({ name: "running", attemptId: d.attemptId, attemptNo: d.attemptNo, passMark: d.passMark, questions: d.questions });
  }

  async function submit(attemptId: string) {
    setBusy(true);
    setError(null);
    const r = await call(endpoint, { action: "submit", attemptId, answers });
    setBusy(false);
    if (!r.ok) return setError(r.error ?? null);
    setPhase({ name: "done", result: (r.data as { result: AttemptResult }).result });
    router.refresh();
  }

  if (phase.name === "intro") {
    return (
      <div className="st-sheet p-6">
        <p className="max-w-[56ch] text-[15px] leading-relaxed">Ten questions on this module. You need <strong>{passMark}%</strong> to pass and open the next module. There is no timer. Your earlier attempts stay on your record.</p>
        <button type="button" onClick={start} disabled={busy} className="o-btn mt-4 inline-flex items-center gap-2">{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{busy ? "Preparing your questions…" : "Start the assessment"}</button>
        {error && <p role="alert" className="mt-3 text-[13.5px] text-[var(--app-rose)]">{error}</p>}
      </div>
    );
  }

  if (phase.name === "running") {
    const q = phase.questions[index];
    const last = index === phase.questions.length - 1;
    const answered = Object.keys(answers).length;
    return (
      <div className="st-sheet p-6">
        <p className="text-[12.5px] font-bold text-[var(--m-muted)]">Attempt {phase.attemptNo}. Question {index + 1} of {phase.questions.length}, {answered} answered.</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--m-rule)]" role="progressbar" aria-valuemin={0} aria-valuemax={phase.questions.length} aria-valuenow={answered}><div className="h-full bg-[var(--m-accent)]" style={{ width: `${(answered / phase.questions.length) * 100}%` }} /></div>
        <h2 className="mt-5 text-[17px] font-semibold leading-snug">{q.stem}</h2>
        <fieldset className="mt-4 space-y-2">
          <legend className="sr-only">Choose one answer</legend>
          {q.options.map((o) => (
            <label key={o.key} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-[14px] ${answers[q.id] === o.key ? "border-[var(--m-accent)] bg-[var(--m-accent-soft)]" : "border-[var(--m-rule)] hover:border-[var(--m-soft)]"}`}>
              <input type="radio" name={q.id} value={o.key} checked={answers[q.id] === o.key} onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.key }))} className="mt-1" />
              <span><span className="font-bold">{o.key}.</span> {o.text}</span>
            </label>
          ))}
        </fieldset>
        {error && <p role="alert" className="mt-3 text-[13.5px] text-[var(--app-rose)]">{error}</p>}
        <div className="mt-6 flex items-center justify-between">
          <button type="button" className="o-btn-ghost" disabled={index === 0 || busy} onClick={() => setIndex((i) => i - 1)}>Back</button>
          {last ? (
            <button type="button" className="o-btn inline-flex items-center gap-2" disabled={busy} onClick={() => submit(phase.attemptId)}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden />}Submit ({answered}/{phase.questions.length} answered)</button>
          ) : (
            <button type="button" className="o-btn" onClick={() => setIndex((i) => i + 1)}>Next</button>
          )}
        </div>
      </div>
    );
  }

  const r = phase.result;
  return (
    <div className="space-y-4">
      <div className={`st-sheet p-6 ${r.passed ? "border-[var(--m-accent)]" : ""}`}>
        <p className="st-serif text-[44px] font-semibold leading-none">{r.percentage}%</p>
        <p className="mt-2 text-[16px] font-bold">{r.passed ? "Passed" : "Not passed yet"}: {r.correct} of {r.total} right, {r.passMark}% needed.</p>
        <p className="mt-1 max-w-[60ch] text-[14px] text-[var(--m-muted)]">{r.passed ? (nextHref ? "The next module is open." : "That was the last module here.") : r.attemptsLeft === 0 ? "You have used all your attempts. Ask your administrator." : "Read the explanations below, revisit the module, and try again when you are ready."}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {r.passed && nextHref ? <Link href={nextHref} className="o-btn">Open the next module</Link> : null}
          {!r.passed && r.attemptsLeft !== 0 && <button type="button" className="o-btn" onClick={() => { setPhase({ name: "intro" }); setIndex(0); setAnswers({}); }}>Try again</button>}
          <Link href={moduleHref} className="o-btn-ghost">Back to the module</Link>
        </div>
      </div>
      <ol className="space-y-3">
        {r.review.map((q, n) => (
          <li key={q.id} className="st-sheet p-4">
            <p className="flex items-start gap-2 text-[14.5px] font-bold leading-snug">{q.right ? <Check size={17} className="mt-0.5 shrink-0 text-[var(--m-accent)]" aria-label="Right" /> : <X size={17} className="mt-0.5 shrink-0 text-[var(--app-rose)]" aria-label="Wrong" />}<span>{n + 1}. {q.stem}</span></p>
            <ul className="mt-2 space-y-1 text-[13.5px]">
              {q.options.map((o) => (
                <li key={o.key} className={o.key === q.correctKey ? "font-bold text-[var(--m-accent-ink)]" : o.key === q.yourKey ? "text-[var(--app-rose)]" : "text-[var(--m-muted)]"}>
                  {o.key}. {o.text}{o.key === q.correctKey ? " (correct)" : o.key === q.yourKey ? " (your answer)" : ""}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[13.5px] leading-relaxed">{q.explanation}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
