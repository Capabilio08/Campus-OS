import Link from "next/link";
import { ArrowRight, BadgeCheck, Banknote, Landmark, Receipt, Search, TrendingDown, TrendingUp, TriangleAlert } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { ensureDefaultAccounts, ensureDefaultVoucherTypes } from "@/app/org/campus/finance/tally-actions";
import { ink, initials } from "./people-shared";
import { Banner, Pills } from "./AcademicsScreens";
import { DeleteVoucherButton, NewAccountForm, SyncErpButton } from "./TallyForms";
import { ReportPrint } from "./ReportPrint";
import { VoucherEntry } from "./VoucherEntry";
import "./academics.css";
import "./attendance.css";
import "./finance.css";
import "./finance-books.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
export interface FinanceParams { student?: string; q?: string; status?: string; ledger?: string; open?: string; r?: string; from?: string; to?: string }
const go = (v: string, extra: Record<string, string | null | undefined> = {}) => `/org/campus/finance?v=${v}${Object.entries(extra).filter(([, x]) => x).map(([k, x]) => `&${k}=${encodeURIComponent(x!)}`).join("")}`;
const inr = (v: number) => `₹${Math.abs(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const short = (v: number) => { const a = Math.abs(v); return `${v < 0 ? "-" : ""}₹${a >= 1e7 ? `${(a / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `${(a / 1e5).toFixed(2)} L` : a.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`; };
const day = (d: Date | string) => (typeof d === "string" ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }));
const GROUPS = [["asset", "Assets"], ["liability", "Liabilities"], ["equity", "Capital"], ["income", "Income"], ["expense", "Expenses"]] as const;
const TYPE_TONE: Record<string, string> = { receipt: "in", sales: "in", payment: "out", purchase: "out", contra: "mv", journal: "mv" };

interface Acc { id: string; code: string; name: string; group_type: string; sub_group: string | null; opening_balance: number; opening_side: string; dr: number; cr: number }
/** Every ledger with its running totals. Closing balance is signed so a debit-side ledger is positive and a credit-side one negative. */
async function ledgers(collegeId: string, upto?: string) {
  const rows = await q<Acc>(
    `select a.id, a.code, a.name, a.group_type, a.sub_group, a.opening_balance::float8 opening_balance, a.opening_side,
            coalesce(sum(e.debit),0)::float8 dr, coalesce(sum(e.credit),0)::float8 cr from fin.accounts a left join fin.voucher_entries e on e.account_id=a.id ${upto ? "left join fin.vouchers v on v.id=e.voucher_id and v.voucher_date <= $2::date" : ""}
      where a.college_id=$1 ${upto ? "and (e.id is null or v.id is not null)" : ""} group by a.id order by a.code`, upto ? [collegeId, upto] : [collegeId]);
  return rows.map((a) => ({ ...a, closing: (a.opening_side === "debit" ? a.opening_balance : -a.opening_balance) + a.dr - a.cr }));
}

export async function FinanceView({ collegeId, view, sp, canEdit }: { collegeId: string; view: string; sp: FinanceParams; canEdit: boolean }) {
  if (view === "entry") return <EntryScreen collegeId={collegeId} sp={sp} />;
  if (view === "vouchers") return <Daybook collegeId={collegeId} sp={sp} canEdit={canEdit} />;
  if (view === "ledgers") return <Ledgers collegeId={collegeId} sp={sp} canEdit={canEdit} />;
  if (view === "trial") return <Reports collegeId={collegeId} sp={sp} canEdit={canEdit} />;
  return <Overview collegeId={collegeId} canEdit={canEdit} />;
}

async function Overview({ collegeId, canEdit }: { collegeId: string; canEdit: boolean }) {
  const [accs, [fee], months, mix, owers, [ex], byDept] = await Promise.all([
    ledgers(collegeId),
    q<{ due: number; paid: number; overdue: number }>("select coalesce(sum(amount_due),0)::float8 due, coalesce(sum(amount_paid),0)::float8 paid, coalesce(sum(amount_due-amount_paid) filter (where due_on < current_date and status in ('due','partial')),0)::float8 overdue from fin.fee_ledger where college_id=$1", [collegeId]),
    q<{ m: string; ym: string; amt: number }>("select to_char(date_trunc('month', paid_at),'Mon') m, to_char(date_trunc('month', paid_at),'YYYY-MM') ym, sum(amount)::float8 amt from fin.payments where college_id=$1 and status='settled' and paid_at >= date_trunc('month', current_date) - interval '5 months' group by 1,2 order by 2", [collegeId]),
    q<{ fee_type: string; due: number; paid: number }>("select fee_type, sum(amount_due)::float8 due, sum(amount_paid)::float8 paid from fin.fee_ledger where college_id=$1 group by 1 order by 2 desc", [collegeId]),
    q<{ id: string; name: string; roll: string | null; programme: string | null; owes: number }>(`select s.id, s.full_name name, coalesce(s.roll_no, s.admission_no) roll, p.name programme, sum(l.amount_due - l.amount_paid)::float8 owes from fin.fee_ledger l join sis.students s on s.id=l.student_id left join acad.programs p on p.id=s.program_id where l.college_id=$1 and l.status in ('due','partial') and l.due_on < current_date group by s.id, p.name order by owes desc limit 6`, [collegeId]),
    q<{ pending: number; payroll: number; paid: number }>("select (select count(*)::int from fin.expenses where college_id=$1 and status='submitted') pending, (select count(*)::int from fin.payroll_runs where college_id=$1 and status in ('in_review','approved')) payroll, (select coalesce(sum(paid_amount),0)::float8 from fin.expenses where college_id=$1 and status='paid') paid", [collegeId]),
    q<{ name: string; due: number; paid: number }>("select d.name, sum(l.amount_due - l.amount_paid)::float8 due, sum(l.amount_paid)::float8 paid from fin.fee_ledger l join sis.students s on s.id=l.student_id join acad.programs p on p.id=s.program_id join acad.departments d on d.id=p.department_id where l.college_id=$1 group by d.name order by 2 desc", [collegeId]),
  ]);
  const bal = (code: string) => accs.find((a) => a.code === code)?.closing ?? 0, cash = bal("1010"), bank = bal("1020");
  const income = accs.filter((a) => a.group_type === "income").reduce((s, a) => s - a.closing, 0), spend = accs.filter((a) => a.group_type === "expense").reduce((s, a) => s + a.closing, 0);
  const rate = fee.due ? Math.round((1000 * fee.paid) / fee.due) / 10 : 0, peak = Math.max(1, ...months.map((m) => m.amt)), maxMix = Math.max(1, ...mix.map((m) => m.due)), maxDept = Math.max(1, ...byDept.map((d) => d.due + d.paid));
  return (
    <div className="flex flex-col gap-5">
      <section className="fb-hero">
        <div className="at-ring" data-tone={rate >= 85 ? "good" : rate >= 65 ? "mid" : "bad"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${rate * 3.6}deg, #eee9df 0)` }}><div><b>{rate}%</b><small>fees collected</small></div></div>
        <div className="fb-hbody"><small>Finance</small><h2>{short(fee.paid)} collected, {short(fee.due - fee.paid)} still to come in</h2><p>{short(fee.overdue)} of that is past its due date. The books show {short(cash + bank)} in cash and bank today.</p>
          <div className="fb-act"><Link href={go("entry")} className="o-btn"><Receipt size={15} aria-hidden /> Receive a fee</Link><Link href={go("entry")} className="o-btn o-btn-ghost">New voucher</Link>{canEdit && <SyncErpButton />}</div></div>
      </section>
      <div className="fb-kpis">{[[Banknote, "Cash in hand", cash, ""], [Landmark, "Bank balance", bank, ""], [TrendingUp, "Income booked", income, "good"], [TrendingDown, "Spent", spend, "out"]].map(([I, l, v, t]) => { const Icon = I as typeof Banknote; return <div key={l as string} data-t={t}><Icon size={18} aria-hidden /><small>{l as string}</small><b>{short(v as number)}</b></div>; })}</div>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Collections, last six months</h2><Link href="/org/campus/finance?v=payments">All payments</Link></div>
          {months.length === 0 ? <p className="at-note">No payments yet.</p> : <div className="rs-hist">{months.map((m) => <div key={m.ym}><em>{short(m.amt)}</em><i data-g="b" style={{ height: `${Math.max(4, (100 * m.amt) / peak)}%` }} /><small>{m.m}</small></div>)}</div>}</section>
        <section className="at-panel"><div className="at-head"><h2>Waiting on you</h2></div>
          <ul className="fb-wait"><li><Link href="/org/campus/finance?v=expenses&status=submitted"><b>{ex.pending}</b><span>expenses to approve</span><ArrowRight size={14} aria-hidden /></Link></li><li><Link href="/org/campus/finance?v=payroll"><b>{ex.payroll}</b><span>salary runs to review or pay</span><ArrowRight size={14} aria-hidden /></Link></li><li><Link href={go("vouchers")}><b>{short(ex.paid)}</b><span>paid out in expenses</span><ArrowRight size={14} aria-hidden /></Link></li></ul></section>
      </div>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>By fee type</h2><small>collected against billed</small></div>{mix.map((m) => { const p = m.due ? Math.round((100 * m.paid) / m.due) : 0; return <div key={m.fee_type} className="at-dept wide"><span style={{ textTransform: "capitalize" }}>{m.fee_type}<small>{short(m.paid)} of {short(m.due)}</small></span><div className="at-track"><i data-tone={p >= 85 ? "good" : p >= 65 ? "mid" : "bad"} style={{ width: `${(100 * m.due) / maxMix}%`, opacity: .35 }} /><i data-tone={p >= 85 ? "good" : p >= 65 ? "mid" : "bad"} style={{ width: `${(100 * m.paid) / maxMix}%`, marginTop: "-10px" }} /></div><b>{p}%</b></div>; })}</section>
        <section className="at-panel"><div className="at-head"><h2>Largest overdue</h2><small>tap to receive</small></div>
          {owers.length === 0 ? <p className="at-note">No overdue fees.</p> : owers.map((o) => <Link key={o.id} href={go("entry", { student: o.id })} className="at-watch"><i className="fb-av" style={{ background: ink(o.name) }} aria-hidden>{initials(o.name)}</i><span><b>{o.name}</b><small>{o.roll ?? "—"} · {o.programme ?? "—"}</small></span><em data-tone="bad">{short(o.owes)}</em></Link>)}</section>
      </div>
      <section className="at-panel"><div className="at-head"><h2>Still to collect, by department</h2></div>{byDept.map((d) => <div key={d.name} className="at-dept wide"><span>{d.name}</span><div className="at-track"><i data-tone="bad" style={{ width: `${(100 * d.due) / maxDept}%` }} /></div><b>{short(d.due)}</b></div>)}</section>
    </div>
  );
}

async function EntryScreen({ collegeId, sp }: { collegeId: string; sp: FinanceParams }) {
  await ensureDefaultAccounts(collegeId); await ensureDefaultVoucherTypes(collegeId);
  const [accounts, types, recent] = await Promise.all([
    q<{ id: string; code: string; name: string; group: string }>("select id, code, name, group_type as group from fin.accounts where college_id=$1 order by code", [collegeId]),
    q<{ code: string; label: string; prefix: string; hint: string | null }>("select code, label, prefix, hint from fin.voucher_types where college_id=$1 order by is_system desc, label", [collegeId]),
    q<{ id: string; no: string; type: string; on: Date; narration: string; total: number }>("select id, voucher_no no, voucher_type type, voucher_date \"on\", narration, total_amount::float8 total from fin.vouchers where college_id=$1 order by created_at desc limit 6", [collegeId]),
  ]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Voucher entry" hint="Receive a student's fee in three steps, or post any receipt, payment, contra or journal voucher. Every entry must balance." />
      <VoucherEntry accounts={accounts} types={types} today={today} initialStudent={/^[0-9a-f-]{36}$/i.test(sp.student ?? "") ? sp.student! : undefined} />
      {recent.length > 0 && <section className="at-panel"><div className="at-head"><h2>Just posted</h2><Link href={go("vouchers")}>Daybook</Link></div><ul className="fb-recent">{recent.map((v) => <li key={v.id}><em data-k={TYPE_TONE[v.type] ?? "mv"}>{v.type}</em><span><b>{v.no}</b><small>{v.narration}</small></span><strong>{inr(v.total)}</strong></li>)}</ul></section>}
    </div>
  );
}

async function Daybook({ collegeId, sp, canEdit }: { collegeId: string; sp: FinanceParams; canEdit: boolean }) {
  const text = (sp.q ?? "").trim().slice(0, 60), type = (sp.status ?? "").trim(), from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? "") ? sp.from! : "", to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? "") ? sp.to! : "";
  const [types, rows, [t]] = await Promise.all([
    q<{ code: string; label: string }>("select code, label from fin.voucher_types where college_id=$1 order by is_system desc, label", [collegeId]),
    q<{ id: string; no: string; type: string; d: string; reference: string | null; narration: string; source: string | null; total: number; lines: { acc: string; code: string; dr: number; cr: number }[] }>(
      `select v.id, v.voucher_no no, v.voucher_type type, to_char(v.voucher_date,'YYYY-MM-DD') d, v.reference, v.narration, v.source_type source, v.total_amount::float8 total,
              coalesce((select json_agg(json_build_object('acc', a.name, 'code', a.code, 'dr', e.debit::float8, 'cr', e.credit::float8) order by e.debit desc, a.code) from fin.voucher_entries e join fin.accounts a on a.id=e.account_id where e.voucher_id=v.id), '[]'::json) lines
         from fin.vouchers v where v.college_id=$1 and ($2='' or v.voucher_type=$2) and ($3='' or v.voucher_date >= $3::date) and ($4='' or v.voucher_date <= $4::date) and ($5='' or v.narration ilike '%'||$5||'%' or v.voucher_no ilike '%'||$5||'%' or v.reference ilike '%'||$5||'%')
        order by v.voucher_date desc, v.created_at desc limit 150`, [collegeId, type, from, to, text]),
    q<{ n: number; total: number }>("select count(*)::int n, coalesce(sum(total_amount),0)::float8 total from fin.vouchers where college_id=$1", [collegeId]),
  ]);
  const days = [...Map.groupBy(rows, (r) => r.d)], keep = { q: text, status: type, from, to };
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Daybook" hint="Every voucher in date order, the way an accountant reads it." stats={[{ n: t.n.toLocaleString("en-IN"), l: "vouchers" }, { n: short(t.total), l: "turnover" }]}>{canEdit && <SyncErpButton />}<Link href={go("entry")} className="o-btn">New voucher</Link></Banner>
      <form className="at-filter" role="search"><input type="hidden" name="v" value="vouchers" />{type && <input type="hidden" name="status" value={type} />}
        <label className="grow at-search"><Search size={16} aria-hidden /><input name="q" defaultValue={text} placeholder="Narration, voucher number, student name or reference" aria-label="Search the daybook" /></label>
        <label className="fb-d">From <input type="date" name="from" defaultValue={from} /></label><label className="fb-d">To <input type="date" name="to" defaultValue={to} /></label><button type="submit" className="o-btn">Apply</button></form>
      <Pills items={[{ key: "", label: "All" }, ...types.map((x) => ({ key: x.code, label: x.label }))]} current={type} hrefOf={(k) => go("vouchers", { ...keep, status: k })} />
      {rows.length === 0 ? <div className="al-empty"><b>No voucher matches</b><p>Post a voucher, or sync the fee receipts and paid expenses.</p></div> : days.map(([d, list]) => (
        <section key={d} className="fb-day"><header><b>{day(d)}</b><span>{list.length} voucher{list.length === 1 ? "" : "s"} · {inr(list.reduce((a, v) => a + v.total, 0))}</span></header>
          {list.map((v) => { const open = sp.open === v.id; return (
            <article key={v.id} className="fb-v" data-k={TYPE_TONE[v.type] ?? "mv"}><Link href={go("vouchers", { ...keep, open: open ? null : v.id })} className="fb-vh"><em>{v.type}</em><span><b>{v.narration}</b><small>{v.no}{v.reference ? ` · ${v.reference}` : ""}{v.source && v.source !== "manual" ? ` · ${v.source === "fee_receipt" ? "fee receipt" : "from the ERP"}` : ""}</small></span><strong>{inr(v.total)}</strong></Link>
              {open && <div className="fb-lines"><table><thead><tr><th>Particulars</th><th className="r">Debit</th><th className="r">Credit</th></tr></thead><tbody>{v.lines.map((l, i) => <tr key={i}><td>{l.dr > 0 ? "Dr " : "Cr "}<Link href={go("ledgers", { ledger: l.code })}>{l.code} {l.acc}</Link></td><td className="r">{l.dr > 0 ? inr(l.dr) : ""}</td><td className="r">{l.cr > 0 ? inr(l.cr) : ""}</td></tr>)}</tbody></table>{canEdit && (!v.source || v.source === "manual") && <div className="fb-del"><DeleteVoucherButton id={v.id} /> <small>Delete this voucher</small></div>}</div>}</article>); })}</section>))}
      {rows.length === 150 && <p className="at-note">Showing the latest 150. Narrow by date or type.</p>}
    </div>
  );
}

async function Ledgers({ collegeId, sp, canEdit }: { collegeId: string; sp: FinanceParams; canEdit: boolean }) {
  await ensureDefaultAccounts(collegeId);
  const accs = await ledgers(collegeId);
  const pick = sp.ledger ? accs.find((a) => a.code === sp.ledger || a.id === sp.ledger) : null;
  if (pick) {
    const lines = await q<{ id: string; on: Date; no: string; type: string; narration: string; dr: number; cr: number }>("select v.id, v.voucher_date \"on\", v.voucher_no no, v.voucher_type type, v.narration, e.debit::float8 dr, e.credit::float8 cr from fin.voucher_entries e join fin.vouchers v on v.id=e.voucher_id where e.account_id=$1 order by v.voucher_date, v.created_at limit 400", [pick.id]);
    const start = pick.opening_side === "debit" ? pick.opening_balance : -pick.opening_balance;
    const stmt = lines.map((l, i) => ({ ...l, run: Math.round((start + lines.slice(0, i + 1).reduce((a, x) => a + x.dr - x.cr, 0)) * 100) / 100 }));
    const side = (v: number) => `${inr(v)} ${v >= 0 ? "Dr" : "Cr"}`;
    return (
      <div className="flex flex-col gap-5">
        <Link href={go("ledgers")} className="at-back">← Chart of accounts</Link>
        <Banner title={`${pick.code} · ${pick.name}`} hint={`${pick.group_type} · ${pick.sub_group ?? ""}`} stats={[{ n: side(pick.opening_side === "debit" ? pick.opening_balance : -pick.opening_balance), l: "opening" }, { n: inr(pick.dr), l: "total debit" }, { n: inr(pick.cr), l: "total credit" }, { n: side(pick.closing), l: "closing" }]} />
        <section className="fb-lines big"><table><thead><tr><th>Date</th><th>Voucher</th><th>Narration</th><th className="r">Debit</th><th className="r">Credit</th><th className="r">Balance</th></tr></thead><tbody>
          {stmt.length === 0 ? <tr><td colSpan={6} className="fb-none">No entries in this ledger yet.</td></tr> : stmt.map((l) => <tr key={l.id + l.no}><td>{day(l.on)}</td><td><Link href={go("vouchers", { open: l.id })}>{l.no}</Link></td><td>{l.narration}</td><td className="r">{l.dr > 0 ? inr(l.dr) : ""}</td><td className="r">{l.cr > 0 ? inr(l.cr) : ""}</td><td className="r">{side(l.run)}</td></tr>)}</tbody></table></section>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Chart of accounts" hint="Every ledger the books use, grouped the way a balance sheet is. Open one for its statement." stats={[{ n: accs.length, l: "ledgers" }]} />
      {canEdit && <NewAccountForm />}
      {GROUPS.map(([g, label]) => { const list = accs.filter((a) => a.group_type === g); if (!list.length) return null; const subs = [...Map.groupBy(list, (a) => a.sub_group ?? label)]; return (
        <section key={g} className="at-panel"><div className="at-head"><h2>{label}</h2><small>{short(list.reduce((s, a) => s + (g === "income" || g === "liability" || g === "equity" ? -a.closing : a.closing), 0))}</small></div>
          {subs.map(([sub, items]) => <div key={sub} className="fb-sub"><h3>{sub}</h3>{items.map((a) => { const v = g === "income" || g === "liability" || g === "equity" ? -a.closing : a.closing; return <Link key={a.id} href={go("ledgers", { ledger: a.code })} className="fb-led"><b>{a.code}</b><span>{a.name}</span><strong data-neg={v < 0}>{v === 0 ? "—" : short(v)}</strong></Link>; })}</div>)}</section>); })}
    </div>
  );
}

async function Reports({ collegeId, sp, canEdit }: { collegeId: string; sp: FinanceParams; canEdit: boolean }) {
  await ensureDefaultAccounts(collegeId);
  const upto = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? "") ? sp.to! : undefined;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), asOn = upto ?? today;
  const [accs, college, history] = await Promise.all([
    ledgers(collegeId, upto), letterhead(collegeId),
    q<{ id: string; report: string; as_on: string | null; by: string; at: Date; copy: number }>("select id, report, to_char(as_on,'YYYY-MM-DD') as_on, printed_by_name by, printed_at at, (row_number() over (partition by report, as_on order by printed_at))::int copy from fin.print_log where college_id=$1 order by printed_at desc limit 12", [collegeId]),
  ]);
  const r = ["trial", "pl", "bs"].includes(sp.r ?? "") ? sp.r! : "trial";
  const sum = (g: string, sign = 1) => accs.filter((a) => a.group_type === g).reduce((s, a) => s + sign * a.closing, 0);
  const income = sum("income", -1), expense = sum("expense"), surplus = income - expense, totalDr = accs.reduce((s, a) => s + Math.max(0, a.closing), 0), totalCr = accs.reduce((s, a) => s + Math.max(0, -a.closing), 0);
  const balanced = Math.abs(totalDr - totalCr) < 0.01, keep = { to: upto };
  const assets = sum("asset"), liab = sum("liability", -1), equity = sum("equity", -1) + surplus;
  const title = r === "trial" ? "Trial balance" : r === "pl" ? "Income and expenditure account" : "Balance sheet";
  const y = Number(asOn.slice(0, 4)), fy = Number(asOn.slice(5, 7)) >= 4 ? y : y - 1;
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Books and reports" hint={`Trial balance, income and expenditure, and balance sheet${upto ? ` as on ${day(upto)}` : ""}, from every posted voucher.`} stats={[{ n: balanced ? "Balanced" : inr(totalDr - totalCr), l: "debit against credit" }, { n: short(surplus), l: surplus >= 0 ? "surplus" : "deficit" }]}>{canEdit && <SyncErpButton />}</Banner>
      <div className="fb-bar"><Pills items={[{ key: "trial", label: "Trial balance" }, { key: "pl", label: "Income and expenditure" }, { key: "bs", label: "Balance sheet" }]} current={r} hrefOf={(k) => go("trial", { r: k, ...keep })} />
        <form className="fb-asof"><input type="hidden" name="v" value="trial" /><input type="hidden" name="r" value={r} /><label>As on <input type="date" name="to" defaultValue={upto ?? ""} max={today} /></label><button type="submit" className="o-btn o-btn-ghost">Apply</button></form></div>
      <ReportPrint report={title} asOn={asOn}>
        <article className="fb-report">
          <header className="fb-lh"><h1>{college.name}</h1>{college.address && <p>{college.address}</p>}{(college.phone || college.email) && <p>{[college.phone, college.email].filter(Boolean).join("  ·  ")}</p>}
            <div className="fb-title"><h2>{title}</h2><p>As on {day(asOn)} <span>·</span> Financial year {fy}-{String(fy + 1).slice(2)}</p><small>All amounts in rupees (₹)</small></div></header>
          {r === "trial" && <><table><thead><tr><th>Code</th><th>Particulars</th><th className="r">Debit (₹)</th><th className="r">Credit (₹)</th></tr></thead><tbody>{accs.filter((a) => a.closing !== 0).map((a) => <tr key={a.id}><td>{a.code}</td><td>{a.name}</td><td className="r">{a.closing > 0 ? inr(a.closing) : ""}</td><td className="r">{a.closing < 0 ? inr(a.closing) : ""}</td></tr>)}</tbody>
            <tfoot><tr><td /><td>Total</td><td className="r">{inr(totalDr)}</td><td className="r">{inr(totalCr)}</td></tr></tfoot></table><p className="fb-chk" data-ok={balanced}>{balanced ? <><BadgeCheck size={16} aria-hidden /> Debit equals credit.</> : <><TriangleAlert size={16} aria-hidden /> The books differ by {inr(totalDr - totalCr)}.</>}</p></>}
          {r === "pl" && <div className="fb-cols"><div><Sec title="Expenditure" list={accs.filter((a) => a.group_type === "expense")} sign={1} />{surplus > 0 && <div className="fb-rep-sec"><div className="tot"><span>Surplus carried to capital</span><b>{inr(surplus)}</b></div></div>}</div><div><Sec title="Income" list={accs.filter((a) => a.group_type === "income")} sign={-1} />{surplus < 0 && <div className="fb-rep-sec"><div className="tot"><span>Deficit</span><b>{inr(surplus)}</b></div></div>}</div></div>}
          {r === "bs" && <><div className="fb-cols"><div><Sec title="Liabilities" list={accs.filter((a) => a.group_type === "liability")} sign={-1} /><Sec title="Capital" list={accs.filter((a) => a.group_type === "equity")} sign={-1} /><div className="fb-rep-sec"><div><span>{surplus >= 0 ? "Surplus for the period" : "Deficit for the period"}</span><b>{inr(surplus)}</b></div></div><div className="fb-rep-sec"><div className="tot"><span>Total liabilities and capital</span><b>{inr(liab + equity)}</b></div></div></div><div><Sec title="Assets" list={accs.filter((a) => a.group_type === "asset")} sign={1} /></div></div>
            <p className="fb-chk" data-ok={Math.abs(assets - liab - equity) < 0.01}>{Math.abs(assets - liab - equity) < 0.01 ? <><BadgeCheck size={16} aria-hidden /> Assets equal liabilities plus capital.</> : <><TriangleAlert size={16} aria-hidden /> Assets and liabilities differ by {inr(assets - liab - equity)}. Opening balances may be missing.</>}</p></>}
          <footer className="fb-sign"><div><i />Accountant</div><div><i />Finance officer</div><div><i />Principal</div><p>Prepared from the vouchers posted in the books of {college.name}.</p></footer>
        </article>
      </ReportPrint>
      <PrintTimeline rows={history} />
    </div>
  );
}

async function letterhead(collegeId: string) {
  const [c] = await q<{ name: string }>("select name from platform.colleges where id=$1", [collegeId]);
  const p = new Map((await q<{ key: string; value: string | null }>("select key, value from accred.entries where college_id=$1 and framework='profile' and key in ('address','phone','email')", [collegeId])).map((r) => [r.key, r.value]));
  return { name: c?.name ?? "The institution", address: p.get("address") ?? null, phone: p.get("phone") ?? null, email: p.get("email") ?? null };
}

/** Who printed which report, and when. */
export function PrintTimeline({ rows }: { rows: { id: string; report: string; as_on: string | null; by: string; at: Date; copy: number }[] }) {
  return (
    <section className="at-panel"><div className="at-head"><h2>Print history</h2><small>every copy taken, newest first</small></div>
      {rows.length === 0 ? <p className="at-note">Nothing has been printed yet. Each print is recorded here with the name of who took it.</p> : <ol className="fb-tl">{rows.map((p) => (
        <li key={p.id}><i aria-hidden>{p.by.split(" ").map((w) => w[0]).slice(0, 2).join("")}</i><div><b>{p.by} printed the {p.report.toLowerCase()}</b><small>{p.as_on ? `As on ${day(p.as_on)} · ` : ""}copy no. {p.copy}</small></div><time>{p.at.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: true })}</time></li>))}</ol>}</section>
  );
}

function Sec({ title, list, sign }: { title: string; list: { id: string; name: string; closing: number }[]; sign: 1 | -1 }) {
  return <div className="fb-rep-sec"><h3>{title}</h3>{list.filter((a) => a.closing !== 0).map((a) => <div key={a.id}><span>{a.name}</span><b>{inr(sign * a.closing)}</b></div>)}<div className="tot"><span>Total {title.toLowerCase()}</span><b>{inr(list.reduce((s, a) => s + sign * a.closing, 0))}</b></div></div>;
}
