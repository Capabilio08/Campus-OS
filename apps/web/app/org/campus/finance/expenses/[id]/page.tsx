import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, FileText } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { ModuleFrame } from "@/components/campus/ModuleFrame";
import { Pill, EmptyState } from "@/components/org/ui";
import { tintStyle } from "@/components/campus/Cards";
import { ExpenseActions, FileForm, SelectQuoteButton } from "@/components/campus/FinanceForms";

export const metadata: Metadata = { title: "Expense — Campus OS" };
const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN")}`;
const dmy = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : null);
const STEPS = [["draft", "Raised"], ["submitted", "With management"], ["approved", "Approved"], ["paid", "Paid"]] as const;
const TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = { paid: "ok", approved: "ok", submitted: "warn", draft: "neutral", rejected: "bad", cancelled: "neutral" };

interface E { id: string; expense_no: string; title: string; category: string; status: string; description: string | null; needed_by: Date | null; estimated: string; approved: string | null; paid: string | null; paid_on: Date | null; method: string | null; reference: string | null; decision_note: string | null; requester: string; department: string | null; vendor: string | null; created_at: Date; budget: string | null; spent: string | null }

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await orgPageContext();
  const access = await campusAccess(ctx.institutionId, ctx.role);
  if (!access.money || (ctx.kind !== "admin" && ctx.kind !== "leader")) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const P = [collegeId, id];
  const [e] = await campusQueryParams<E>(
    `select e.id, e.expense_no, e.title, e.category, e.status, e.description, e.needed_by, e.estimated_amount::text estimated, e.approved_amount::text approved, e.paid_amount::text paid, e.paid_on, e.payment_method method, e.payment_ref reference, e.decision_note,
            u.full_name requester, d.name department, e.vendor, e.created_at,
            (select sum(b.amount)::text from fin.budgets b where b.college_id=e.college_id and b.period=to_char(coalesce(e.paid_on, e.created_at),'YYYY-MM') and (b.department_id is null or b.department_id=e.department_id) and (b.category is null or b.category=e.category)) budget, null::text spent
       from fin.expenses e join platform.users u on u.id=e.requested_by left join acad.departments d on d.id=e.department_id where e.college_id=$1 and e.id=$2`, P);
  if (!e) notFound();
  const [files, events, vendors] = await Promise.all([
    campusQueryParams<{ id: string; kind: string; vendor_name: string | null; amount: string | null; valid_until: Date | null; note: string | null; is_selected: boolean; original_name: string; uploader: string; created_at: Date }>(
      "select f.id, f.kind, f.vendor_name, f.amount::text amount, f.valid_until, f.note, f.is_selected, f.original_name, u.full_name uploader, f.created_at from fin.expense_files f join platform.users u on u.id=f.uploaded_by where f.college_id=$1 and f.expense_id=$2 order by f.kind, f.amount nulls last, f.created_at", P),
    campusQueryParams<{ action: string; note: string | null; actor: string; at: Date }>("select ev.action, ev.note, u.full_name actor, ev.at from fin.expense_events ev join platform.users u on u.id=ev.actor where ev.college_id=$1 and ev.expense_id=$2 order by ev.at desc", P),
    campusQueryParams<{ id: string; name: string }>("select id, name from fin.vendors where college_id=$1 and active order by name", [collegeId]),
  ]);
  const canAct = true;
  const quotes = files.filter((f) => f.kind === "quotation");
  const bills = files.filter((f) => f.kind === "bill");
  const proofs = files.filter((f) => f.kind === "payment_proof");
  const lowest = quotes.length ? Math.min(...quotes.map((q) => Number(q.amount))) : null;
  const selected = quotes.find((q) => q.is_selected);
  const stepIdx = e.status === "rejected" || e.status === "cancelled" ? -1 : STEPS.findIndex(([k]) => k === e.status);
  const amountNow = Number(e.paid ?? e.approved ?? (selected ? selected.amount : e.estimated));
  const editable = ["draft", "submitted"].includes(e.status);

  const fileLink = (f: { id: string; original_name: string }) => <a href={`/api/campus/files/${f.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-lp-body text-[13px] font-bold text-[var(--t-fg)] underline"><FileText size={14} aria-hidden="true" />{f.original_name}</a>;

  return (
    <ModuleFrame moduleKey="finance" activeKey="expenses">
      <div className="flex flex-col gap-5" style={tintStyle("finance")}>
        <header className="cos-hero p-6 sm:p-8">
          <Link href="/org/campus/finance?v=expenses" className="relative font-lp-body text-[12.5px] font-bold text-[var(--m-muted)] hover:text-[var(--m-ink)]">← All expenses</Link>
          <div className="relative mt-3 flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0"><p className="font-lp-body text-[13px] font-bold text-[var(--m-muted)]">{e.expense_no}, {e.category}</p><h1 className="font-lp-display text-[30px] font-bold leading-tight text-[var(--m-ink)] sm:text-[38px]">{e.title}</h1>
              <p className="mt-1 font-lp-body text-[14px] text-[var(--m-muted)]">Needed by {e.requester}{e.department ? `, ${e.department}` : ""}. Raised {dmy(e.created_at)}{e.needed_by ? `, needed by ${dmy(e.needed_by)}` : ""}.</p></div>
            <div className="flex flex-wrap gap-3">
              <div className="rounded-2xl bg-[#fff] px-4 py-3"><p className="cos-num text-[26px] text-[var(--m-ink)]">{inr(e.estimated)}</p><p className="font-lp-body text-[12px] font-bold text-[var(--m-muted)]">Estimated</p></div>
              {e.approved && <div className="rounded-2xl bg-[#fff] px-4 py-3"><p className="cos-num text-[26px] text-[var(--m-ink)]">{inr(e.approved)}</p><p className="font-lp-body text-[12px] font-bold text-[var(--m-muted)]">Approved</p></div>}
              {e.paid && <div className="rounded-2xl bg-[#fff] px-4 py-3"><p className="cos-num text-[26px] text-[#1f6b3a]">{inr(e.paid)}</p><p className="font-lp-body text-[12px] font-bold text-[var(--m-muted)]">Paid</p></div>}
            </div>
          </div>
          <ol className="relative mt-6 flex flex-wrap items-center gap-2">
            {e.status === "rejected" || e.status === "cancelled" ? <li><Pill tone="bad">{e.status === "rejected" ? "Rejected" : "Cancelled"}</Pill></li> : STEPS.map(([k, l], i) => (
              <li key={k} className="flex items-center gap-2"><span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-lp-body text-[13px] font-bold ${i <= stepIdx ? "bg-[var(--m-ink)] text-[#fff]" : "bg-[#fff]/70 text-[var(--m-muted)]"}`}>{i < stepIdx && <Check size={13} aria-hidden="true" />}{l}</span>{i < STEPS.length - 1 && <span aria-hidden className="h-px w-5 bg-[var(--m-soft)]" />}</li>
            ))}
          </ol>
        </header>

        {canAct && ["draft", "submitted", "approved"].includes(e.status) && (
          <section className="cos-card p-5"><h2 className="mb-1 font-lp-display text-[18px] font-bold text-[var(--m-ink)]">{e.status === "draft" ? "Next step" : e.status === "submitted" ? "Waiting for management" : "Waiting for Finance"}</h2>
            <p className="mb-4 font-lp-body text-[13px] text-[var(--m-muted)]">{e.status === "draft" ? "Attach at least one quotation or bill, choose the preferred quotation, then send it for approval." : e.status === "submitted" ? "Approve to release it to Finance, or send it back." : "Management has approved. Finance releases the payment and records how it was paid."}</p>
            <ExpenseActions expenseId={e.id} status={e.status} amount={amountNow} /></section>
        )}
        {e.decision_note && <p className="cos-card px-5 py-3 font-lp-body text-[13.5px] text-[var(--m-ink)]"><span className="font-bold">Management note: </span>{e.decision_note}</p>}

        <section className="cos-card p-5">
          <h2 className="font-lp-display text-[18px] font-bold text-[var(--m-ink)]">Vendor quotations</h2>
          <p className="mb-4 mt-0.5 font-lp-body text-[13px] text-[var(--m-muted)]">Collect quotations from different vendors and choose one. The chosen vendor and amount carry into the approval.</p>
          {quotes.length === 0 ? <EmptyState title="No quotation yet" body="Upload a quotation from each vendor you asked." /> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left font-lp-body text-[13px]"><thead><tr className="text-[12px] text-[var(--m-muted)]"><th className="py-2 pr-3 font-bold">Vendor</th><th className="py-2 pr-3 text-right font-bold">Amount</th><th className="py-2 pr-3 font-bold">Valid until</th><th className="py-2 pr-3 font-bold">File</th><th className="py-2 font-bold" /></tr></thead>
              <tbody>{quotes.map((q) => (
                <tr key={q.id} className={`border-t border-[var(--m-rule)] ${q.is_selected ? "bg-[var(--m-accent-soft)]/50" : ""}`}>
                  <td className="py-2.5 pr-3 font-bold text-[var(--m-ink)]">{q.vendor_name}{Number(q.amount) === lowest && quotes.length > 1 && <span className="ml-2"><Pill tone="ok">Lowest</Pill></span>}{q.is_selected && <span className="ml-2"><Pill tone="info">Chosen</Pill></span>}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{inr(q.amount)}</td><td className="py-2.5 pr-3">{dmy(q.valid_until) ?? <span className="text-[var(--m-muted)]">Not given</span>}</td>
                  <td className="py-2.5 pr-3">{fileLink(q)}</td><td className="py-2.5 text-right">{canAct && editable && !q.is_selected && <SelectQuoteButton expenseId={e.id} fileId={q.id} />}</td></tr>))}</tbody></table></div>
          )}
          {canAct && editable && (
            <div className="mt-5 rounded-2xl border-2 border-dashed border-[var(--m-soft)] bg-[var(--m-ground)]/60 p-5"><h3 className="font-lp-display text-[17px] font-bold text-[var(--m-ink)]">Upload a quotation</h3><p className="mb-4 mt-0.5 font-lp-body text-[13px] text-[var(--m-muted)]">Take a photo or choose the PDF the vendor sent. Repeat for each vendor, then choose one above.</p><FileForm expenseId={e.id} kind="quotation" vendors={vendors} /></div>
          )}
        </section>

        <div className="grid gap-5 xl:grid-cols-2">
          <section className="cos-card p-5"><h2 className="font-lp-display text-[18px] font-bold text-[var(--m-ink)]">Bills and invoices</h2>
            <ul className="mt-3 flex flex-col gap-2">{bills.length === 0 && <li className="font-lp-body text-[13px] text-[var(--m-muted)]">None yet.</li>}{bills.map((b) => <li key={b.id} className="flex items-center justify-between gap-3 font-lp-body text-[13px]">{fileLink(b)}<span className="tabular-nums text-[var(--m-muted)]">{b.amount ? inr(b.amount) : ""}</span></li>)}</ul>
            {canAct && !["rejected", "cancelled"].includes(e.status) && <details className="mt-4"><summary className="cursor-pointer font-lp-body text-[13.5px] font-extrabold text-[var(--m-ink)]">Add a bill</summary><div className="mt-4"><FileForm expenseId={e.id} kind="bill" vendors={vendors} /></div></details>}</section>
          <section className="cos-card p-5"><h2 className="font-lp-display text-[18px] font-bold text-[var(--m-ink)]">Payment</h2>
            {e.status === "paid" ? <dl className="mt-3 grid grid-cols-2 gap-3 font-lp-body text-[13.5px]"><div><dt className="text-[12px] font-bold text-[var(--m-muted)]">Paid on</dt><dd>{dmy(e.paid_on)}</dd></div><div><dt className="text-[12px] font-bold text-[var(--m-muted)]">Method</dt><dd>{e.method?.replace("_", " ")}</dd></div><div><dt className="text-[12px] font-bold text-[var(--m-muted)]">Reference</dt><dd>{e.reference ?? "None"}</dd></div><div><dt className="text-[12px] font-bold text-[var(--m-muted)]">Paid to</dt><dd>{e.vendor ?? "Not recorded"}</dd></div></dl>
              : <p className="mt-3 font-lp-body text-[13px] text-[var(--m-muted)]">Not paid yet. Finance records the payment after management approves.</p>}
            <ul className="mt-3 flex flex-col gap-2">{proofs.map((b) => <li key={b.id}>{fileLink(b)}</li>)}</ul>
            {canAct && ["approved", "paid"].includes(e.status) && <details className="mt-4"><summary className="cursor-pointer font-lp-body text-[13.5px] font-extrabold text-[var(--m-ink)]">Add payment proof</summary><div className="mt-4"><FileForm expenseId={e.id} kind="payment_proof" vendors={vendors} /></div></details>}</section>
        </div>

        <section className="cos-card p-5"><h2 className="mb-3 font-lp-display text-[18px] font-bold text-[var(--m-ink)]">What happened</h2>
          <ol className="flex flex-col border-l-2 border-[var(--m-rule)] pl-5">{events.map((ev, i) => (<li key={i} className="relative pb-4"><span aria-hidden className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full bg-[var(--t-fg)]" /><p className="font-lp-body text-[14px] font-bold text-[var(--m-ink)]">{ev.action.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())} <span className="font-normal text-[var(--m-muted)]">by {ev.actor}</span></p>{ev.note && <p className="font-lp-body text-[13px] text-[var(--m-muted)]">{ev.note}</p>}<p className="font-lp-body text-[12px] text-[var(--m-muted)]">{ev.at.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p></li>))}</ol></section>
      </div>
    </ModuleFrame>
  );
}
