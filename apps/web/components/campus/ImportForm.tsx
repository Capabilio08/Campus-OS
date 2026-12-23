"use client";

import { useActionState, useState } from "react";
import { importAction, type ImportState } from "@/app/org/campus/import/actions";
import { Field } from "./Form";

export interface DatasetInfo { kind: string; label: string; columns: { key: string; required?: boolean; hint: string }[] }

export function ImportForm({ datasets }: { datasets: DatasetInfo[] }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(importAction, {});
  const [kind, setKind] = useState(datasets[0].kind);
  const ds = datasets.find((d) => d.kind === kind)!;
  return (
    <div className="flex flex-col gap-5">
      <form action={action} className="cos-card flex flex-col gap-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What are you importing"><select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className="o-input">{datasets.map((d) => <option key={d.kind} value={d.kind}>{d.label}</option>)}</select></Field>
          <Field label="CSV file" hint="From ECAP, MasterSoft or Excel: use Save as, CSV UTF-8. Up to 5,000 rows."><input name="file" type="file" accept=".csv,text/csv" className="o-input" required /></Field>
        </div>
        <div className="rounded-2xl bg-[var(--m-ground)] p-4">
          <p className="mb-2 font-lp-body text-[13px] font-extrabold text-[var(--m-ink)]">Columns for {ds.label.toLowerCase()} <a href={`/api/campus/import/template?kind=${kind}`} className="ml-2 font-bold text-[var(--m-accent-ink)] underline">Download the template</a></p>
          <ul className="flex flex-wrap gap-2">{ds.columns.map((c) => <li key={c.key} title={c.hint} className={`rounded-full px-3 py-1 font-lp-body text-[12px] font-bold ${c.required ? "bg-[var(--m-ink)] text-[#fff]" : "bg-[#fff] text-[var(--m-muted)]"}`}>{c.key}</li>)}</ul>
          <p className="mt-2 font-lp-body text-[12px] text-[var(--m-muted)]">Dark columns are required. Column names can be in any order.</p>
        </div>
        {state.error && <p role="alert" className="rounded-xl border border-[#e8b4b8] bg-[#fde8ea] px-4 py-3 font-lp-body text-[13.5px] font-bold text-[#b4141f]">{state.error}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" name="mode" value="preview" disabled={pending} className="rounded-full border border-[var(--m-ink)] px-6 py-2.5 font-lp-body text-[13.5px] font-extrabold text-[var(--m-ink)] disabled:opacity-60">{pending ? "Checking…" : "Check the file"}</button>
          <button type="submit" name="mode" value="commit" disabled={pending} className="rounded-full bg-[var(--m-ink)] px-6 py-2.5 font-lp-body text-[13.5px] font-extrabold text-[#fff] disabled:opacity-60">Import the rows that pass</button>
        </div>
      </form>
      {state.rows && (
        <section className="cos-card p-6" aria-live="polite">
          <h2 className="font-lp-display text-[20px] font-bold text-[var(--m-ink)]">{state.mode === "commit" ? `${state.ok} of ${state.total} rows imported` : `Check complete: ${state.ok} of ${state.total} rows are ready`}</h2>
          <p className="mt-1 font-lp-body text-[13.5px] text-[var(--m-muted)]">{state.mode === "preview" ? "Nothing has been saved yet. Fix the rows that failed and check again, or import the rows that passed." : state.failed ? `${state.failed} rows were skipped. Fix them in your file and import it again; rows already imported are not duplicated, they show as already existing.` : "Everything in the file was imported."}</p>
          {state.failed ? <ul className="mt-4 flex max-h-[360px] flex-col gap-1.5 overflow-auto">{state.rows.filter((r) => !r.ok).slice(0, 200).map((r) => <li key={r.row} className="rounded-xl bg-[#fde8ea] px-3.5 py-2 font-lp-body text-[13px] text-[#b4141f]"><span className="font-bold">Row {r.row}:</span> {r.message}</li>)}</ul> : null}
        </section>
      )}
    </div>
  );
}
