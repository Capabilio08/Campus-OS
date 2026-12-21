import { redirect } from 'next/navigation';
import { Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';

interface Cell { weekday: number; meal: string; items: string }
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MEALS = ['breakfast', 'lunch', 'snacks', 'dinner'];

async function save(f: FormData): Promise<void> {
  'use server';
  const r = await api('/v1/hostel/mess', { method: 'POST', collegeId: String(f.get('college')), body: { weekday: Number(f.get('weekday')), meal: String(f.get('meal')), items: String(f.get('items')).trim() } });
  redirect(`/app/hostel/mess?${r.ok ? 'ok=Menu updated.' : `error=${encodeURIComponent(r.message ?? 'Could not save')}`}`);
}

export default async function Mess({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Cell[]>('Mess menu', '/v1/hostel/mess');
  if (isPage(r)) return r.page;
  const today = ((new Date().getDay() + 6) % 7) + 1;
  const cell = (d: number, m: string) => r.data.find((c) => c.weekday === d && c.meal === m)?.items ?? '-';
  return (
    <div className="page wide-page">
      <h1>Mess menu</h1>
      <p className="page-lede">The week's meals. Today is outlined.</p>
      <Flash ok={f.ok} error={f.error} />
      <div className="scroll-x"><div className="menu-grid" role="table" aria-label="Weekly mess menu">
        <div className="mh" />{DAYS.map((d, i) => <div key={d} className="mh">{d}{i + 1 === today ? ' · today' : ''}</div>)}
        {MEALS.map((m) => (<>
          <div key={m} className="mh" style={{ textTransform: 'capitalize' }}>{m}</div>
          {DAYS.map((d, i) => <div key={`${m}${d}`} className={i + 1 === today ? 'today' : undefined}>{cell(i + 1, m)}</div>)}
        </>))}
      </div></div>
      <details className="gcard gform"><summary>Change a meal</summary>
        <div className="gbody"><form action={save}><input type="hidden" name="college" value={r.college} />
          <label>Day<select name="weekday" defaultValue={today}>{DAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select></label>
          <label>Meal<select name="meal" defaultValue="lunch">{MEALS.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
          <label className="grow">Items<input name="items" required minLength={2} maxLength={300} placeholder="Rice, dal, rasam" /></label>
          <button className="btn small" type="submit">Save</button></form></div></details>
    </div>
  );
}
