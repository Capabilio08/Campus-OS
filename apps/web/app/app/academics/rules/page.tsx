import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Calculator, FileCheck2, Pencil, Plus } from 'lucide-react';
import { Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';
import { date } from '../../../../lib/format';

interface Card { id: string; name: string; scope: 'college' | 'degree' | 'program'; scopeName: string; batch: string | null; note: string | null; publishedVersion: number | null; publishedAt: string | null; hasDraft: boolean; canEdit: boolean; summary: string[] }
interface Data { sets: Card[]; defaults: string[] }
interface Year { id: string; label: string }
interface Degree { id: string; name: string; streams: { id: string; code: string; stream: string }[] }
const SCOPE: Record<string, string> = { college: 'Whole college', degree: 'One degree', program: 'One program' };

async function create(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege(); if (!college) redirect('/app/academics');
  const [kind, id] = String(f.get('applies') ?? '').split(':');
  const r = await api<{ id: string }>('/v1/rules', { method: 'POST', collegeId: college.collegeId, body: { name: String(f.get('name') ?? ''), degreeId: kind === 'degree' ? id : '', programId: kind === 'program' ? id : '', copyFrom: String(f.get('copyFrom') ?? ''), fromYearId: String(f.get('fromYearId') ?? '') } });
  redirect(r.ok && r.data ? `/app/academics/rules/${r.data.id}?ok=${encodeURIComponent('Draft created from the starting rules. Adjust it, test it, then publish.')}` : `/app/academics/rules?error=${encodeURIComponent(r.message ?? 'Could not create the rule set')}`);
}

export default async function Rules({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; batch?: string }> }) {
  const f = await searchParams; const college = await getCollege();
  const r = await load<Data>('Rules and formulas', '/v1/rules');
  if (isPage(r)) return r.page;
  const degrees = (await api<Degree[]>('/v1/academics/degrees', { collegeId: r.college })).data ?? [];
  const years = (await api<Year[]>('/v1/academics/years', { collegeId: r.college })).data ?? [];
  return (
    <div className="page wide-page rl">
      <div className="page-head"><div><h1>Rules and formulas</h1><p className="page-lede">How marks, grades, CGPA and attendance are calculated, as your university’s regulations say. A head of department can draft rules for their programs. The Principal or Registrar publishes them. Nothing changes for anyone until a draft is published.</p></div></div>
      <Flash ok={f.ok} error={f.error} />
      <details className="gcard" open={r.data.sets.length === 0 || !!f.batch}><summary><Plus size={16} aria-hidden="true" /> Add a rule set</summary><div className="gbody">
        <form action={create} className="ap-form">
          <label>Name<input name="name" required minLength={2} maxLength={80} placeholder="For example: JNTUK R20 B.Tech" /></label>
          <label>Applies to<select name="applies" defaultValue="college:"><option value="college:">The whole college</option>
            {degrees.map((d) => <optgroup key={d.id} label={d.name}><option value={`degree:${d.id}`}>All of {d.name}</option>{d.streams.map((s) => <option key={s.id} value={`program:${s.id}`}>{s.code} · {s.stream} only</option>)}</optgroup>)}</select></label>
          <label>Applies to students admitted<select name="fromYearId" defaultValue={f.batch ?? ''}><option value="">In every batch</option>
            {years.map((y) => <option key={y.id} value={y.id}>From the {y.label} batch onwards</option>)}</select></label>
          <label>Start from<select name="copyFrom" defaultValue=""><option value="">The standard starting rules</option>{r.data.sets.map((s) => <option key={s.id} value={s.id}>Copy of {s.name}</option>)}</select></label>
          <div><button className="btn" type="submit">Create draft</button></div>
        </form>
        <p className="gmeta" style={{ marginTop: '.7rem', maxWidth: '72ch' }}>Each student follows the rules of the batch they joined in, for the whole course. A batch rule set covers that batch and every later one until a newer one starts, so a new academic year follows the latest rules unless you set new ones. The most specific scope applies first: a program beats its degree, which beats the whole college. Where none is published, the standard rules below are used.</p>
      </div></details>

      <h2 className="pp-h">Rule sets <small>{r.data.sets.length}</small></h2>
      {r.data.sets.length === 0 ? <p className="notice" role="status">No rule sets yet, so the standard rules are in force.</p> : (
        <section className="rl-grid" aria-label="Rule sets">{r.data.sets.map((s) => (
          <Link key={s.id} href={`/app/academics/rules/${s.id}`} className="rl-card">
            <header><span className="rp-ico"><Calculator size={20} aria-hidden="true" /></span>
              {s.publishedVersion ? <span className="ex-chip good"><FileCheck2 size={12} aria-hidden="true" /> In force · v{s.publishedVersion}</span> : <span className="ex-chip idle">Not published</span>}</header>
            <h3>{s.name}</h3><p className="rp-auth">{SCOPE[s.scope]}: {s.scopeName} · {s.batch ? `${s.batch} batch onwards` : 'every batch'}</p>
            {s.summary.map((x) => <p key={x} className="rl-line">{x}</p>)}
            <footer>{s.hasDraft && <span className="ex-chip warn"><Pencil size={12} aria-hidden="true" /> Draft waiting</span>}{s.publishedAt && <span className="gmeta">Published {date(s.publishedAt)}</span>}</footer>
          </Link>))}</section>)}

      <h2 className="pp-h">Standard rules <small>used where nothing is published</small></h2>
      <section className="ex-card"><ul className="rl-plain">{r.data.defaults.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="ex-hint">These match how the college has been grading so far. Check them against your university’s regulations before relying on them.</p></section>
    </div>
  );
}
