import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Chip, Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getAccess } from '../../../../lib/access';
import { date, inr } from '../../../../lib/format';

interface Plan { id: string; name: string; fee_type: string; year_label: string; program_code: string | null; applies_to: string; bus_route: string | null; amount: number; due_on: string; active: boolean; students: number }
interface Options { years: { id: string; label: string }[]; programs: { id: string; code: string; name: string }[]; routes: string[] }
const WHO: Record<string, string> = { all: 'Every student', hostel: 'Hostel residents', bus: 'College bus riders' };
const TYPES = ['tuition', 'transport', 'hostel', 'mess', 'exam', 'lab', 'library', 'sports', 'other'];

async function create(f: FormData): Promise<void> {
  'use server';
  const v = (k: string) => String(f.get(k) ?? '').trim() || undefined;
  const r = await api<{ id: string }>('/v1/fees/plans', { method: 'POST', collegeId: String(f.get('college')), body: { name: v('name'), feeType: v('feeType'), academicYearId: v('academicYearId'), programId: v('programId'), appliesTo: v('appliesTo') ?? 'all', busRoute: v('busRoute'), amount: Number(f.get('amount')), dueOn: v('dueOn') } });
  redirect(r.ok ? '/app/fees/plans?ok=Plan added. Use “Bill existing students” to raise it for students already enrolled; new enrolments, hostel placements and bus assignments are billed automatically.' : `/app/fees/plans?error=${encodeURIComponent(r.message ?? 'Could not add the plan')}`);
}

async function apply(f: FormData): Promise<void> {
  'use server';
  const r = await api<{ added: number }>(`/v1/fees/plans/${String(f.get('id'))}/apply`, { method: 'POST', collegeId: String(f.get('college')) });
  redirect(r.ok && r.data ? `/app/fees/plans?ok=${encodeURIComponent(r.data.added === 0 ? 'Every matching student was already billed for this plan.' : `Billed ${r.data.added.toLocaleString('en-IN')} students.`)}` : `/app/fees/plans?error=${encodeURIComponent(r.message ?? 'Could not bill students')}`);
}

async function toggle(f: FormData): Promise<void> {
  'use server';
  const r = await api(`/v1/fees/plans/${String(f.get('id'))}/active`, { method: 'POST', collegeId: String(f.get('college')), body: { active: f.get('active') === 'true' } });
  redirect(r.ok ? '/app/fees/plans?ok=Plan updated.' : `/app/fees/plans?error=${encodeURIComponent(r.message ?? 'Could not update the plan')}`);
}

export default async function FeePlans({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Plan[]>('Fee plans', `/v1/fees/plans?q=${encodeURIComponent(f.q ?? '')}`);
  if (isPage(r)) return r.page;
  const canManage = (await getAccess(r.college)).has('fees.manage');
  const opts = canManage ? (await api<Options>('/v1/fees/plans/options', { collegeId: r.college })).data : null;
  const hidden = <input type="hidden" name="college" value={r.college} />;
  return (
    <div className="page wide-page">
      <h1>Fee plans</h1>
      <p className="page-lede">What the college charges, and who it applies to. Fees are billed to students automatically: tuition when they enrol, the hostel fee when they are placed in a room, the bus fee when they take a route. Moving out waives anything still unpaid.</p>
      <Flash ok={f.ok} error={f.error} />
      {canManage && opts && (
        <details className="gcard gform" open={r.data.length === 0}><summary>Add a fee plan</summary>
          <div className="gbody"><form action={create}>{hidden}
            <label>Name<input name="name" required minLength={2} maxLength={80} placeholder="Tuition - Term 1" /></label>
            <label>Type<select name="feeType" defaultValue="tuition">{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
            <label>Academic year<select name="academicYearId" required defaultValue=""><option value="" disabled>Choose</option>{opts.years.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</select></label>
            <label>Program<select name="programId" defaultValue=""><option value="">All programs</option>{opts.programs.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
            <label>Charged to<select name="appliesTo" defaultValue="all"><option value="all">Every student</option><option value="hostel">Hostel residents only</option><option value="bus">College bus riders only</option></select></label>
            <label>Bus route <small>(bus plans only)</small><select name="busRoute" defaultValue=""><option value="">Any route</option>{opts.routes.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
            <label>Amount (₹)<input name="amount" type="number" min={0} step="0.01" required /></label>
            <label>Due date<input name="dueOn" type="date" required /></label>
            <button className="btn small" type="submit">Add plan</button></form></div></details>
      )}
      <form method="get" className="filters" role="search" aria-label="Find a fee plan">
        <label>Find a plan<input name="q" defaultValue={f.q ?? ''} type="search" placeholder="Name, type, program or route" /></label>
        <button className="btn small" type="submit">Search</button>{f.q && <Link className="link" href="/app/fees/plans">Clear</Link>}
      </form>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Plan</th><th>Year</th><th>Charged to</th><th>Amount</th><th>Due</th><th>Students billed</th>{canManage && <th />}</tr></thead>
        <tbody>{r.data.map((p) => (
          <tr key={p.id}><td><strong>{p.name}</strong><br /><small>{p.fee_type}{p.program_code ? ` · ${p.program_code}` : ' · all programs'}</small></td><td>{p.year_label}</td>
            <td>{WHO[p.applies_to]}{p.bus_route ? ` · ${p.bus_route}` : ''}</td><td>{inr(p.amount)}</td><td>{date(p.due_on)}</td><td>{p.students.toLocaleString('en-IN')}{!p.active && <> <Chip tone="warn">paused</Chip></>}</td>
            {canManage && <td className="inline-form">
              {p.active && <form action={apply}>{hidden}<input type="hidden" name="id" value={p.id} /><button className="btn small" type="submit">Bill existing students</button></form>}
              <form action={toggle}>{hidden}<input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value={p.active ? 'false' : 'true'} /><button className="btn small ghost" type="submit">{p.active ? 'Pause' : 'Resume'}</button></form></td>}</tr>
        ))}{r.data.length === 0 && <tr><td colSpan={7}>{f.q ? 'No plan matches that search.' : 'No fee plans yet. Add one above.'}</td></tr>}</tbody></table></div>
    </div>
  );
}
