import { Check, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { sqlOutputDetail, type AttemptEvidence } from "@/lib/arena/attempt-evidence";

const LINES = 14;
const ROWS = 6;
const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/**
 * One Arena task as a single picture: what was asked, the student's real work, what it produced, which checks passed and the seal.
 * Everything shown is recorded data; a part with nothing recorded is left out, never filled in.
 */
export function ProofSnapshot({ data }: { data: AttemptEvidence }) {
  const lines = data.submissionText?.trim().split("\n") ?? [];
  const output = sqlOutputDetail(data.grade?.detail);
  const table = output && !("error" in output) ? output : null;
  const checks = data.ticket?.comparison.map((c) => ({ label: c.label, passed: c.passed })) ?? data.grade?.checks ?? [];
  const passed = data.ticket ? data.ticket.checksPassed : checks.filter((c) => c.passed).length;
  const total = data.ticket ? data.ticket.checksTotal : checks.length;
  const verified = data.completedAt !== null && data.seal?.intact !== false;
  return (
    <figure aria-label={`Proof snapshot: ${data.title}`} className="mt-4 overflow-hidden rounded-2xl bg-[#141414] text-white">
      <div className="flex items-start justify-between gap-4 p-5">
        <div className="min-w-0">
          <p className="text-[12px] text-white/60">{[data.company, data.areaName, data.toolLabel].filter(Boolean).join(" · ")}</p>
          <p className="mt-1 font-lp-display text-[20px] font-bold leading-tight">{data.title}</p>
          <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-white/75">{data.requester ? `${data.requester}: ` : ""}{data.scenario}</p>
        </div>
        {total > 0 && (
          <p className="shrink-0 rounded-xl bg-white px-3 py-2 text-center text-[#141414]">
            <span className="block font-lp-display text-[24px] font-bold leading-none">{passed}/{total}</span>
            <span className="text-[11px] font-bold">checks passed</span>
          </p>
        )}
      </div>

      {(lines.length > 0 || table) && (
        <div className={`grid gap-px border-y border-white/10! bg-white/10 ${lines.length > 0 && table ? "md:grid-cols-2" : ""}`}>
          {lines.length > 0 && (
            <div className="min-w-0 bg-[#1d1d1d] p-4">
              <p className="mb-2 text-[11.5px] font-bold text-white/55">The work, as submitted</p>
              <pre className="overflow-x-auto font-lp-mono text-[12px] leading-relaxed text-[#e8f5ee]">{lines.slice(0, LINES).join("\n")}</pre>
              {lines.length > LINES && <p className="mt-1 text-[11.5px] text-white/45">{lines.length - LINES} more lines in the full record</p>}
            </div>
          )}
          {table && (
            <div className="min-w-0 overflow-x-auto bg-[#1d1d1d] p-4">
              <p className="mb-2 text-[11.5px] font-bold text-white/55">What it produced</p>
              <table className="w-full border-collapse font-lp-mono text-[12px]">
                <thead><tr>{table.columns.map((c) => <th key={c} className="border-b border-white/20! py-1 pr-3 text-left font-semibold">{c}</th>)}</tr></thead>
                <tbody>{table.rows.slice(0, ROWS).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="whitespace-nowrap py-0.5 pr-3 text-white/85">{v === null ? "NULL" : String(v)}</td>)}</tr>)}</tbody>
              </table>
              {(table.rows.length > ROWS || table.truncated) && <p className="mt-1 text-[11.5px] text-white/45">More rows in the full record</p>}
            </div>
          )}
        </div>
      )}

      {checks.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 px-5 pt-4">
          {checks.map((c, i) => (
            <li key={i} className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${c.passed ? "bg-[#17784a]" : "bg-[#b4141f]"}`}>
              {c.passed ? <Check size={11} aria-hidden /> : <X size={11} aria-hidden />}<span className="sr-only">{c.passed ? "Passed: " : "Not passed: "}</span>{c.label}
            </li>
          ))}
        </ul>
      )}

      <figcaption className="flex flex-wrap items-center justify-between gap-2 p-5 pt-4 text-[12px]">
        <span className="flex items-center gap-1.5 font-bold">
          {verified ? <ShieldCheck size={15} aria-hidden className="text-[#ff5701]" /> : <ShieldAlert size={15} aria-hidden className="text-white/60" />}
          {verified ? `Verified on Capabilio · ${fmt(data.completedAt!)}` : data.seal?.intact === false ? "Does not match the sealed record" : "Not yet verified"}
          {data.seal?.explained ? " · explained in interview" : ""}
        </span>
        {data.seal && <span className="font-lp-mono text-white/55">seal {data.seal.fingerprint.slice(0, 16)}</span>}
      </figcaption>
    </figure>
  );
}
