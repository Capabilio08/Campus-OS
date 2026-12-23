"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { PublicQuestion } from "@/lib/staff/diagnostic";

/** One question at a time. Answers stay in the browser until the end; the server grades them, so the correct keys never leave it. */
export function DiagnosticRunner({ diagnosticId, questions, backHref }: { diagnosticId: string; questions: PublicQuestion[]; backHref: string }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = questions[index];
  const last = index === questions.length - 1;
  const answered = Object.keys(answers).length;

  async function submit() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/staff/diagnostic", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "submit", diagnosticId, answers }) });
    const json = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(json?.error ?? "Something went wrong.");
      setBusy(false);
      return;
    }
    router.push(backHref);
    router.refresh();
  }

  if (!q) return null;
  return (
    <div className="o-card p-6">
      <p className="font-lp-body text-[12px] font-bold uppercase tracking-wide text-app-muted">
        Question {index + 1} of {questions.length} · {answered} answered
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/10" role="progressbar" aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={answered}>
        <div className="h-full bg-app-charcoal transition-[width]" style={{ width: `${(answered / questions.length) * 100}%` }} />
      </div>
      <h2 className="mt-5 font-lp-body text-[17px] font-semibold leading-snug text-app-charcoal">{q.stem}</h2>
      <fieldset className="mt-4 space-y-2">
        <legend className="sr-only">Choose one answer</legend>
        {q.options.map((o) => {
          const chosen = answers[q.id] === o.key;
          return (
            <label key={o.key} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 font-lp-body text-[14px] ${chosen ? "border-app-charcoal bg-black/[0.04]" : "border-black/10 hover:border-black/30"}`}>
              <input type="radio" name={q.id} value={o.key} checked={chosen} onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.key }))} className="mt-1" />
              <span>
                <span className="font-bold">{o.key}.</span> {o.text}
              </span>
            </label>
          );
        })}
      </fieldset>
      {error && (
        <p role="alert" className="mt-3 font-lp-body text-[13px] text-app-rose">
          {error}
        </p>
      )}
      <div className="mt-6 flex items-center justify-between">
        <button type="button" className="o-btn-ghost" disabled={index === 0 || busy} onClick={() => setIndex((i) => i - 1)}>
          Back
        </button>
        {last ? (
          <button type="button" className="o-btn inline-flex items-center gap-2" disabled={busy} onClick={submit}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Submit ({answered}/{questions.length} answered)
          </button>
        ) : (
          <button type="button" className="o-btn" onClick={() => setIndex((i) => i + 1)}>
            Next
          </button>
        )}
      </div>
    </div>
  );
}
