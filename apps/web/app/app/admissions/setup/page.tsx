import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Flash, hue } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import type { Program, Year } from '../../../../lib/admissions';
import { getCollege } from '../../../../lib/context';

interface Insights { seats: { program: string; year: string; seats: number; taken: number }[] }

const back = (msg: string, kind: 'error' | 'ok', year?: string) => redirect(`/app/admissions/setup?${kind}=${encodeURIComponent(msg)}${year ? `&year=${year}` : ''}`);

async function saveYear(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('id'));
  const res = await api(`/v1/academics/years/${id}`, { method: 'PUT', collegeId: String(f.get('college')), body: { startsOn: String(f.get('startsOn')), endsOn: String(f.get('endsOn')) } });
  return res.ok ? back('Academic year dates updated.', 'ok', id) : back(res.message ?? 'Could not update the year', 'error', id);
}

async function addYear(f: FormData): Promise<void> {
  'use server';
  const res = await api<{ id: string }>('/v1/academics/years', { method: 'POST', collegeId: String(f.get('college')), body: {
    label: String(f.get('label') ?? '').trim(), startsOn: String(f.get('startsOn')), endsOn: String(f.get('endsOn')) } });
  if (!res.ok || !res.data) return back(res.message ?? 'Could not add the year', 'error');
  // students joining this year follow the latest rules unless the college sets new ones for the batch
  if (f.get('rules') === 'new') redirect(`/app/academics/rules?batch=${res.data.id}&ok=${encodeURIComponent('Academic year added. Set the rules for students joining this year below.')}`);
  return back('Academic year added. Students joining it follow the current rules until you set new ones under Academics → Rules.', 'ok');
}
async function addProgram(f: FormData): Promise<void> {
  'use server';
  const res = await api('/v1/academics/programs', { method: 'POST', collegeId: String(f.get('college')), body: {
    code: String(f.get('code') ?? '').trim().toUpperCase(), name: String(f.get('name') ?? '').trim(), durationYears: Number(f.get('durationYears')) } });
  return res.ok ? back('Program added.', 'ok') : back(res.message ?? 'Could not add the program', 'error');
}
async function saveSeats(f: FormData): Promise<void> {
  'use server';
  const year = String(f.get('academicYearId'));
  const n = Number(f.get('seats'));
  if (!Number.isInteger(n) || n < 0) return back('Seats must be a whole number.', 'error', year);
  const res = await api('/v1/academics/seats', { method: 'PUT', collegeId: String(f.get('college')), body: { programId: String(f.get('programId')), academicYearId: year, seats: n } });
  return res.ok ? back('Seats saved.', 'ok', year) : back(res.message ?? 'Could not save seats', 'error', year);
}

export default async function Setup({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; year?: string }> }) {
  const f = await searchParams;
  const college = await getCollege();
  if (!college) redirect('/app/admissions');
  const c = college.collegeId;
  const [programs, years, insights] = await Promise.all([
    api<Program[]>('/v1/academics/programs', { collegeId: c }), api<Year[]>('/v1/academics/years', { collegeId: c }), api<Insights>('/v1/insights/admissions', { collegeId: c }),
  ]);
  const year = years.data?.find((y) => y.id === f.year) ?? years.data?.[0];
  const seatsOf = (code: string) => (insights.data?.seats ?? []).filter((s) => s.program === code && s.year === year?.label).reduce((a, s) => ({ seats: a.seats + s.seats, taken: a.taken + s.taken }), { seats: 0, taken: 0 });
  const hidden = <input type="hidden" name="college" value={c} />;

  return (
    <div className="page wide-page">
      <h1>Programs and seats</h1>
      <p className="page-lede">Choose the academic year, then set how many seats each program admits.</p>
      <details className="gcard gform"><summary>Add a program</summary>
        <div className="gbody"><form action={addProgram}>{hidden}
          <label>Code<input name="code" placeholder="CSE" pattern="[A-Za-z0-9]{2,12}" required /></label>
          <label className="grow">Name<input name="name" placeholder="B.Tech Computer Science" required /></label>
          <label>Years<input name="durationYears" type="number" min={1} max={8} defaultValue={4} required /></label>
          <button className="btn small" type="submit">Add program</button></form></div></details>
      <Flash ok={f.ok} error={f.error} />

      <h2 className="gsection">Academic year</h2>
      <div className="pickrow">
        {years.data?.map((y) => <Link key={y.id} href={`/app/admissions/setup?year=${y.id}`} className={y.id === year?.id ? 'pill-opt on' : 'pill-opt'}>{y.label}</Link>)}
        {years.data?.length === 0 && <p className="notice" role="status">No academic year yet. Add one below.</p>}
      </div>
      {year && (
        <details className="gcard gform"><summary>Change the dates of {year.label}</summary>
          <div className="gbody"><form action={saveYear}>{hidden}<input type="hidden" name="id" value={year.id} />
            <label>Starts<input name="startsOn" type="date" defaultValue={year.starts_on} required /></label>
            <label>Ends<input name="endsOn" type="date" defaultValue={year.ends_on} required /></label>
            <button className="btn small" type="submit">Save dates</button></form>
            <p className="gmeta">The label {year.label} stays, since results and rules refer to it.</p></div></details>
      )}
      <details className="gcard gform"><summary>Add an academic year</summary>
        <div className="gbody"><form action={addYear}>{hidden}
          <label>Label<input name="label" placeholder="2027-28" pattern="[0-9]{4}-[0-9]{2}" required /></label>
          <label>Starts<input name="startsOn" type="date" required /></label>
          <label>Ends<input name="endsOn" type="date" required /></label>
          <fieldset className="gmeta" style={{ border: 0, padding: 0, margin: '.5rem 0' }}><legend>Rules for students who join this year</legend>
            <label><input type="radio" name="rules" value="keep" defaultChecked /> Keep the current rules (they carry over automatically)</label>{' '}
            <label><input type="radio" name="rules" value="new" /> Set new rules for this batch (a new regulation, for example)</label>
          </fieldset>
          <button className="btn small" type="submit">Add year</button></form></div></details>

      <h2 className="gsection">Seats for {year?.label ?? 'the year'} <small>{programs.data?.length ?? 0} programs</small></h2>
      {year && (
        <div className="gcards wide">
          {programs.data?.map((p) => {
            const s = seatsOf(p.code);
            const pct = s.seats ? Math.round((s.taken / s.seats) * 100) : 0;
            return (
              <div key={p.id} className="gcard" style={hue(pct >= 100 ? '#d93a00' : pct >= 70 ? '#f5a524' : '#19b394')}>
                <div className="stack">
                  <span className="gcode">{p.code} · {p.duration_years} years</span><span className="gt">{p.name}</span>
                  <span className="gbar" aria-hidden="true"><span style={{ width: `${Math.min(100, pct)}%`, background: 'var(--h)' }} /></span>
                  <span className="gmeta">{s.taken} filled of {s.seats} seats</span>
                  <form action={saveSeats} className="chips" style={{ marginTop: '.4rem', alignItems: 'center' }}>
                    {hidden}<input type="hidden" name="programId" value={p.id} /><input type="hidden" name="academicYearId" value={year.id} />
                    <label className="sr-only" htmlFor={`seats-${p.id}`}>Seats for {p.name}</label>
                    <input id={`seats-${p.id}`} name="seats" type="number" min={0} defaultValue={s.seats} style={{ width: '6rem' }} />
                    <button className="btn small ghost" type="submit">Save seats</button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
