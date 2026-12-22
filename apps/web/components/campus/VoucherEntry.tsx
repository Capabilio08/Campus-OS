"use client";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BadgeCheck, GraduationCap, Plus, Search, Trash2 } from "lucide-react";
import { postFeeReceiptAction, postVoucherAction } from "@/app/org/campus/finance/entry-actions";
import { allocate, incomeCode, type Due } from "@/lib/campus/finance/receipt";
import "./finance.css";

export interface Acc { id: string; code: string; name: string; group: string }
export interface VType { code: string; label: string; prefix: string; hint: string | null }
interface Hit { id: string; name: string; roll: string | null; programme: string | null; outstanding: number }
interface Detail { student: { id: string; name: string; roll: string | null; admission: string; email: string | null; programme: string | null; status: string }; dues: (Due & { overdue: boolean })[]; recent: { amount: number; method: string; on: string }[] }
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const METHODS = [["cash", "Cash"], ["upi", "UPI"], ["card", "Card"], ["netbanking", "Net banking"], ["cheque", "Cheque"]] as const;

/** Type a student's name, roll or admission number: matches appear with what they owe, and picking one fills the rest. */
function StudentPicker({ onPick, autoFocus }: { onPick: (id: string) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState(""), [hits, setHits] = useState<Hit[]>([]), [open, setOpen] = useState(false), [cur, setCur] = useState(0), [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const search = (v: string) => {
    setQ(v); setOpen(true); setCur(0);
    if (timer.current) clearTimeout(timer.current);
    if (!v.trim()) { setHits([]); setBusy(false); return; }
    setBusy(true);
    timer.current = setTimeout(async () => {
      try { const r = await fetch(`/api/campus/finance/student?q=${encodeURIComponent(v.trim())}`); setHits(r.ok ? ((await r.json()) as { results: Hit[] }).results : []); } catch { setHits([]); } finally { setBusy(false); }
    }, 160);
  };
  const pick = (h: Hit) => { setOpen(false); setQ(h.name); onPick(h.id); };
  return (
    <div className="fn-pick">
      <label className="fn-search"><Search size={17} aria-hidden /><input autoFocus={autoFocus} value={q} onChange={(e) => search(e.target.value)} onFocus={() => q && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setCur((c) => Math.min(hits.length - 1, c + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setCur((c) => Math.max(0, c - 1)); } else if (e.key === "Enter" && open && hits[cur]) { e.preventDefault(); pick(hits[cur]); } else if (e.key === "Escape") setOpen(false); }}
        placeholder="Type a student's name, roll number or admission number" aria-label="Find a student" role="combobox" aria-expanded={open} aria-controls="fn-student-hits" autoComplete="off" /></label>
      {open && q.trim() && <ul id="fn-student-hits" className="fn-hits" role="listbox">{busy && hits.length === 0 ? <li className="fn-hint">Searching…</li> : hits.length === 0 ? <li className="fn-hint">No student found</li> : hits.map((h, i) => (
        <li key={h.id} role="option" aria-selected={i === cur} data-cur={i === cur} onMouseDown={(e) => { e.preventDefault(); pick(h); }} onMouseEnter={() => setCur(i)}><b>{h.name}</b><small>{h.roll ?? "—"} · {h.programme ?? "No programme"}</small><em data-owes={h.outstanding > 0}>{h.outstanding > 0 ? `owes ${inr(h.outstanding)}` : "no dues"}</em></li>))}</ul>}
    </div>
  );
}

function FeeReceipt({ accounts, today, initialStudent }: { accounts: Acc[]; today: string; initialStudent?: string }) {
  const [state, action, pending] = useActionState(postFeeReceiptAction, {});
  const [d, setD] = useState<Detail | null>(null), [sel, setSel] = useState<Set<string>>(new Set()), [amount, setAmount] = useState(""), [edited, setEdited] = useState(false), [method, setMethod] = useState("cash"), [loading, setLoading] = useState(false), [key, setKey] = useState(0);
  const load = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const r = await fetch(`/api/campus/finance/student?id=${id}`); if (!r.ok) throw new Error();
      const data = (await r.json()) as Detail; setD(data); setSel(new Set(data.dues.map((x) => x.ledgerId))); setEdited(false);
      setAmount(String(r2(data.dues.reduce((a, x) => a + (x.due - x.paid), 0))));
    } catch { setD(null); } finally { setLoading(false); }
  }, []);
  useEffect(() => { if (!initialStudent) return; const t = setTimeout(() => void load(initialStudent), 0); return () => clearTimeout(t); }, [initialStudent, load]);
  const ids = useMemo(() => [...sel], [sel]);
  const total = d ? r2(d.dues.filter((x) => sel.has(x.ledgerId)).reduce((a, x) => a + (x.due - x.paid), 0)) : 0;
  const toggle = (id: string) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n); if (!edited && d) setAmount(String(r2(d.dues.filter((x) => n.has(x.ledgerId)).reduce((a, x) => a + (x.due - x.paid), 0)))); };
  const plan = d ? allocate(d.dues, Number(amount) || 0, ids) : { allocations: [], left: 0 };
  const byType = new Map<string, number>(); for (const a of plan.allocations) byType.set(a.feeType, r2((byType.get(a.feeType) ?? 0) + a.apply));
  const acc = (code: string) => accounts.find((a) => a.code === code)?.name ?? code;
  const done = state.no && !state.error;
  if (done) return (
    <div className="fn-done"><BadgeCheck size={44} aria-hidden /><h3>Receipt {state.no}</h3><p>{state.ok}</p><button type="button" className="o-btn" onClick={() => { setKey((k) => k + 1); setD(null); setAmount(""); }}>Receive another fee</button></div>
  );
  return (
    <form action={action} className="fn-fee" key={key}>
      <StudentPicker autoFocus onPick={load} />
      {loading && <p className="fn-hint">Fetching dues…</p>}
      {!d && !loading && <div className="fn-empty"><GraduationCap size={34} aria-hidden /><b>Start with the student</b><p>Type any part of the name or the roll number. Their details, what they owe and the amount fill in for you.</p></div>}
      {d && (
        <>
          <input type="hidden" name="studentId" value={d.student.id} /><input type="hidden" name="only" value={JSON.stringify(ids)} />
          <section className="fn-student"><span className="fn-av" aria-hidden>{d.student.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span><div><b>{d.student.name}</b><small>{d.student.roll ?? d.student.admission} · {d.student.programme ?? "No programme"} · {d.student.email ?? "no email"}</small></div>
            <div className="fn-owe"><small>Outstanding</small><b>{inr(r2(d.dues.reduce((a, x) => a + (x.due - x.paid), 0)))}</b></div>{d.student.status !== "active" && <em className="fn-warn">{d.student.status}</em>}</section>
          {d.dues.length === 0 ? <p className="fn-ok">This student has no dues. Nothing to receive.</p> : (
            <>
              <section className="fn-dues"><div className="fn-h"><h3>Dues</h3><small>tick what this payment is for</small></div>
                <table><thead><tr><th /><th>Fee</th><th>Due on</th><th className="r">Outstanding</th></tr></thead><tbody>{d.dues.map((x) => (
                  <tr key={x.ledgerId} data-on={sel.has(x.ledgerId)}><td><input type="checkbox" checked={sel.has(x.ledgerId)} onChange={() => toggle(x.ledgerId)} aria-label={`Include ${x.description}`} /></td><td><b>{x.description}</b><small>{x.feeType}</small></td><td>{x.dueOn ?? "—"}{x.overdue && <em className="fn-od">overdue</em>}</td><td className="r">{inr(r2(x.due - x.paid))}{x.paid > 0 && <small>of {inr(x.due)}</small>}</td></tr>))}</tbody></table></section>
              <section className="fn-pay"><div className="fn-grid">
                <label>Amount received<input name="amount" type="number" min="1" step="0.01" value={amount} onChange={(e) => { setAmount(e.target.value); setEdited(true); }} required className="fn-amt" /></label>
                <label>Received by<select name="method" value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label>Date<input name="date" type="date" defaultValue={today} max={today} required /></label>
                <label>{method === "cheque" ? "Cheque number" : method === "cash" ? "Reference (optional)" : "Transaction reference"}<input name="reference" maxLength={60} placeholder={method === "cash" ? "Optional" : "UTR / cheque / card slip"} /></label></div>
                <div className="fn-quick"><button type="button" onClick={() => { setAmount(String(total)); setEdited(false); }}>Full {inr(total)}</button>{total > 0 && <button type="button" onClick={() => { setAmount(String(r2(total / 2))); setEdited(true); }}>Half</button>}</div></section>
              <section className="fn-plan"><div className="fn-h"><h3>What this receipt does</h3></div>
                {plan.allocations.length === 0 ? <p className="fn-hint">Enter an amount and pick at least one due.</p> : (
                  <><ul>{plan.allocations.map((a) => <li key={a.ledgerId}><span>{a.description}</span><b>{inr(a.apply)}</b><em data-s={a.status}>{a.status === "paid" ? "cleared" : "part paid"}</em></li>)}</ul>
                    <div className="fn-post"><span>Dr {acc(method === "cash" ? "1010" : "1020")}</span><b>{inr(r2(plan.allocations.reduce((a, x) => a + x.apply, 0)))}</b></div>{[...byType].map(([t, v]) => <div key={t} className="fn-post cr"><span>Cr {acc(incomeCode(t))}</span><b>{inr(v)}</b></div>)}</>)}
                {plan.left > 0.005 && <p className="fn-bad">That is {inr(plan.left)} more than the selected dues. Tick more dues or reduce the amount.</p>}</section>
              <div className="fn-actions"><button type="submit" disabled={pending || plan.allocations.length === 0 || plan.left > 0.005} className="o-btn">{pending ? "Posting…" : `Issue receipt for ${inr(r2(plan.allocations.reduce((a, x) => a + x.apply, 0)))}`}</button></div></>)}
          {d.recent.length > 0 && <p className="fn-recent">Recent: {d.recent.map((r) => `${inr(r.amount)} ${r.method} on ${r.on}`).join(" · ")}</p>}
        </>)}
      {state.error && <p role="alert" className="fn-bad">{state.error}</p>}
    </form>
  );
}

interface Row { side: "Dr" | "Cr"; accountId: string; amount: string; note: string }
function AccountPicker({ accounts, value, onChange, label }: { accounts: Acc[]; value: string; onChange: (id: string) => void; label: string }) {
  const cur = accounts.find((a) => a.id === value);
  const [q, setQ] = useState(cur ? `${cur.code} ${cur.name}` : ""), [open, setOpen] = useState(false), [i, setI] = useState(0);
  const list = useMemo(() => { const t = q.trim().toLowerCase(); return (cur && q === `${cur.code} ${cur.name}` ? accounts : accounts.filter((a) => !t || a.name.toLowerCase().includes(t) || a.code.includes(t) || a.group.toLowerCase().includes(t))).slice(0, 8); }, [accounts, q, cur]);
  const choose = (a: Acc) => { onChange(a.id); setQ(`${a.code} ${a.name}`); setOpen(false); };
  return (
    <div className="fn-acc"><input value={q} aria-label={label} placeholder="Type a ledger" onChange={(e) => { setQ(e.target.value); setOpen(true); setI(0); if (value) onChange(""); }} onFocus={(e) => { setOpen(true); e.target.select(); }} onBlur={() => setTimeout(() => setOpen(false), 120)}
      onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(list.length - 1, x + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); } else if (e.key === "Enter" && open && list[i]) { e.preventDefault(); choose(list[i]); } }} />
      {open && list.length > 0 && <ul role="listbox">{list.map((a, n) => <li key={a.id} data-cur={n === i} onMouseDown={(e) => { e.preventDefault(); choose(a); }}><b>{a.code}</b> {a.name}<small>{a.group}</small></li>)}</ul>}</div>
  );
}

const START: Record<string, Row[]> = {
  receipt: [{ side: "Dr", accountId: "", amount: "", note: "" }, { side: "Cr", accountId: "", amount: "", note: "" }], payment: [{ side: "Dr", accountId: "", amount: "", note: "" }, { side: "Cr", accountId: "", amount: "", note: "" }],
  contra: [{ side: "Dr", accountId: "", amount: "", note: "" }, { side: "Cr", accountId: "", amount: "", note: "" }], journal: [{ side: "Dr", accountId: "", amount: "", note: "" }, { side: "Cr", accountId: "", amount: "", note: "" }],
};
function GeneralVoucher({ type, accounts, today }: { type: VType; accounts: Acc[]; today: string }) {
  const [state, action, pending] = useActionState(postVoucherAction, {});
  const base = (): Row[] => { const rows = (START[type.code] ?? START.journal).map((r) => ({ ...r })); const find = (c: string) => accounts.find((a) => a.code === c)?.id ?? ""; if (type.code === "receipt") rows[0].accountId = find("1010"); if (type.code === "payment") rows[1].accountId = find("1010"); if (type.code === "contra") { rows[0].accountId = find("1020"); rows[1].accountId = find("1010"); } return rows; };
  const [rows, setRows] = useState<Row[]>(base), [narr, setNarr] = useState(""), [key, setKey] = useState(0);
  const dr = r2(rows.filter((r) => r.side === "Dr").reduce((a, r) => a + (Number(r.amount) || 0), 0)), cr = r2(rows.filter((r) => r.side === "Cr").reduce((a, r) => a + (Number(r.amount) || 0), 0)), diff = r2(dr - cr);
  const set = (i: number, p: Partial<Row>) => setRows((rs) => rs.map((r, n) => n === i ? { ...r, ...p } : r));
  const setAmt = (i: number, v: string) => setRows((rs) => { const n = rs.map((r, k) => k === i ? { ...r, amount: v } : r); if (n.length === 2 && i === 0) n[1] = { ...n[1], amount: v }; return n; });
  const json = JSON.stringify(rows.map((r) => ({ accountId: r.accountId, debit: r.side === "Dr" ? Number(r.amount) || 0 : 0, credit: r.side === "Cr" ? Number(r.amount) || 0 : 0, note: r.note })));
  const addRow = () => setRows((rs) => [...rs, { side: diff > 0 ? "Cr" : "Dr", accountId: "", amount: diff === 0 ? "" : String(Math.abs(diff)), note: "" }]);
  if (state.no && !state.error) return <div className="fn-done"><BadgeCheck size={44} aria-hidden /><h3>Voucher {state.no}</h3><p>{state.ok}</p><button type="button" className="o-btn" onClick={() => { setRows(base()); setNarr(""); setKey((k) => k + 1); }}>New {type.label.toLowerCase()} voucher</button></div>;
  return (
    <form action={action} key={key} className="fn-gen">
      <input type="hidden" name="type" value={type.code} /><input type="hidden" name="lines" value={json} />
      <div className="fn-grid"><label>Date<input name="date" type="date" defaultValue={today} required /></label><label>Reference<input name="reference" maxLength={80} placeholder="Bill, cheque or UTR number" /></label></div>
      <div className="fn-lines"><div className="fn-lh"><span>Dr / Cr</span><span>Particulars (ledger)</span><span className="r">Amount ₹</span><span /></div>
        {rows.map((r, i) => (
          <div key={i} className="fn-line" data-side={r.side}><select value={r.side} onChange={(e) => set(i, { side: e.target.value as "Dr" | "Cr" })} aria-label="Debit or credit"><option>Dr</option><option>Cr</option></select>
            <AccountPicker accounts={accounts} value={r.accountId} onChange={(id) => set(i, { accountId: id })} label={`Ledger for line ${i + 1}`} />
            <input className="r" type="number" min="0" step="0.01" value={r.amount} onChange={(e) => setAmt(i, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && i === rows.length - 1) { e.preventDefault(); addRow(); } }} aria-label={`Amount for line ${i + 1}`} placeholder="0.00" />
            <button type="button" onClick={() => setRows((rs) => rs.filter((_, n) => n !== i))} disabled={rows.length <= 2} aria-label="Remove line"><Trash2 size={15} aria-hidden /></button></div>))}
        <button type="button" className="fn-add" onClick={addRow}><Plus size={14} aria-hidden /> Add a line <small>or press Enter in the last amount</small></button></div>
      <div className="fn-tot" data-ok={diff === 0 && dr > 0}><span>Debit <b>{inr(dr)}</b></span><span>Credit <b>{inr(cr)}</b></span><em>{dr === 0 && cr === 0 ? "Enter amounts" : diff === 0 ? "Balanced" : `Short by ${inr(Math.abs(diff))} on the ${diff > 0 ? "credit" : "debit"} side`}</em></div>
      <label className="fn-narr">Narration<textarea name="narration" value={narr} onChange={(e) => setNarr(e.target.value)} rows={2} maxLength={400} required placeholder="What this entry is for" /></label>
      <details className="fn-stu"><summary><GraduationCap size={15} aria-hidden /> Link a student to the narration</summary><StudentPicker onPick={async (id) => { try { const r = await fetch(`/api/campus/finance/student?id=${id}`); const d = (await r.json()) as Detail; setNarr((n) => `${n ? n + " · " : ""}${type.label} for ${d.student.name} (${d.student.roll ?? d.student.admission})`); } catch { /* the narration can be typed instead */ } }} /></details>
      {state.error && <p role="alert" className="fn-bad">{state.error}</p>}
      <div className="fn-actions"><button type="submit" className="o-btn" disabled={pending || diff !== 0 || dr === 0}>{pending ? "Posting…" : `Post ${type.label.toLowerCase()} voucher`}</button></div>
    </form>
  );
}

/** Voucher entry: a voucher type on top, ledger lines with debit and credit that must balance, and a fee receipt that finds the student for you. */
export function VoucherEntry({ accounts, types, today, initialStudent }: { accounts: Acc[]; types: VType[]; today: string; initialStudent?: string }) {
  const [mode, setMode] = useState<string>("fee");
  const t = types.find((x) => x.code === mode);
  return (
    <div className="fn-entry">
      <nav className="fn-types" aria-label="Voucher type"><button type="button" data-on={mode === "fee"} onClick={() => setMode("fee")}><GraduationCap size={15} aria-hidden /> Fee receipt<small>from a student</small></button>
        {types.filter((x) => ["receipt", "payment", "contra", "journal"].includes(x.code)).map((x) => <button key={x.code} type="button" data-on={mode === x.code} data-c={x.code} onClick={() => setMode(x.code)}>{x.label}<small>{x.hint}</small></button>)}</nav>
      <div className="fn-paper">{mode === "fee" ? <FeeReceipt accounts={accounts} today={today} initialStudent={initialStudent} /> : t ? <GeneralVoucher key={t.code} type={t} accounts={accounts} today={today} /> : null}</div>
    </div>
  );
}
