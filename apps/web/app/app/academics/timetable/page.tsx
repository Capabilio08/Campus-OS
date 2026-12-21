import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '../../../../lib/api';
import { DAYS } from '../../../../lib/academics';
import { getAccess } from '../../../../lib/access';
import { getCollege } from '../../../../lib/context';

interface Section { id: string; program_code: string; year_label: string; semester: number; name: string }
interface Period { period: number; label: string; starts_at: string; ends_at: string }
interface Slot { id: string; weekday: number; period: number; room: string | null; course_code: string; course_title: string; faculty_name: string; section_label: string }
interface Detail { offerings: { id: string; course_code: string; course_title: string; faculty_name: string; required_periods: number; scheduled_periods: number }[] }

async function place(f: FormData): Promise<void> {
  'use server';
  const sectionId = String(f.get('sectionId'));
  const r = await api('/v1/academics/timetable/slots', { method: 'POST', collegeId: String(f.get('college')), body: {
    offeringId: String(f.get('offeringId')), weekday: Number(f.get('weekday')), period: Number(f.get('period')), room: String(f.get('room') ?? '').trim() || undefined } });
  redirect(`/app/academics/timetable?sectionId=${sectionId}${r.ok ? '' : `&error=${encodeURIComponent(r.message ?? 'Could not place the period')}`}`);
}
async function drop(f: FormData): Promise<void> {
  'use server';
  await api(`/v1/academics/timetable/slots/${String(f.get('slotId'))}`, { method: 'DELETE', collegeId: String(f.get('college')) });
  redirect(`/app/academics/timetable?sectionId=${String(f.get('sectionId'))}`);
}

const hhmm = (t: string) => t.slice(0, 5);
const MAX_PERIODS = 12; const SPARE_ROWS = 2;

/** Saves the whole bell schedule from the form: kept rows stay, ticked rows are removed, and a filled spare row adds a period. */
async function savePeriods(f: FormData): Promise<void> {
  'use server';
  const sectionId = String(f.get('sectionId') ?? ''); const back = (q: string) => redirect(`/app/academics/timetable?${sectionId ? `sectionId=${sectionId}&` : ''}${q}`);
  const n = Number(f.get('count')); const periods = [];
  for (let i = 0; i < n; i++) {
    if (f.get(`remove${i}`) === 'on') continue;
    const label = String(f.get(`label${i}`) ?? '').trim(); const startsAt = String(f.get(`start${i}`) ?? ''); const endsAt = String(f.get(`end${i}`) ?? '');
    if (!label && !startsAt && !endsAt) continue; // an unused spare row
    periods.push({ period: Number(f.get(`period${i}`)), label: label || `Period ${f.get(`period${i}`)}`, startsAt, endsAt });
  }
  const r = await api('/v1/academics/periods', { method: 'PUT', collegeId: String(f.get('college')), body: { periods } });
  back(r.ok ? 'ok=Period timings saved. Every timetable and the live attendance board use them now.' : `error=${encodeURIComponent(r.message ?? 'Could not save the timings')}`);
}

export default async function Timetable({ searchParams }: { searchParams: Promise<{ sectionId?: string; error?: string; ok?: string }> }) {
  const f = await searchParams;
  const college = await getCollege();
  if (!college) redirect('/app/academics');
  const [sections, periods, perms] = await Promise.all([
    api<Section[]>('/v1/academics/sections', { collegeId: college.collegeId }),
    api<Period[]>('/v1/academics/periods', { collegeId: college.collegeId }),
    getAccess(college.collegeId),
  ]);
  const canEdit = perms.has('acad.manage');
  const used = periods.data?.map((p) => p.period) ?? [];
  const spare = Array.from({ length: Math.max(0, Math.min(SPARE_ROWS, MAX_PERIODS - used.length)) }, (_, i) => Math.max(0, ...used) + 1 + i).filter((n) => n <= MAX_PERIODS);
  const rows = [...(periods.data ?? []).map((p) => ({ period: p.period, label: p.label, start: hhmm(p.starts_at), end: hhmm(p.ends_at), isNew: false })), ...spare.map((n) => ({ period: n, label: '', start: '', end: '', isNew: true }))];
  const week = f.sectionId ? await api<Slot[]>(`/v1/academics/timetable?sectionId=${f.sectionId}`, { collegeId: college.collegeId }) : null;
  const detail = f.sectionId ? await api<Detail>(`/v1/academics/sections/${f.sectionId}`, { collegeId: college.collegeId }) : null;
  const at = (d: number, p: number) => week?.data?.find((s) => s.weekday === d && s.period === p);

  return (
    <div className="page wide-page">
      <h1>Timetable</h1>
      <p className="page-lede">One section’s week. A teacher, a room or a section can’t be in two places in the same period, and you’ll be told which clash it is.</p>
      {f.ok && <p className="notice" role="status">{f.ok}</p>}
      {canEdit && periods.data && (
        <details className="gcard gform" open={!!f.ok || !!f.error?.includes('eriod')}>
          <summary>Period timings</summary>
          <div className="gbody">
            <form action={savePeriods}>
              <input type="hidden" name="college" value={college.collegeId} /><input type="hidden" name="sectionId" value={f.sectionId ?? ''} /><input type="hidden" name="count" value={rows.length} />
              <div className="table-wrap"><table className="table pt-edit"><thead><tr><th>Period</th><th>Name</th><th>Starts</th><th>Ends</th><th>Remove</th></tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={r.period}><td><input type="hidden" name={`period${i}`} value={r.period} />{r.period}{r.isNew && <small> new</small>}</td>
                    <td><input name={`label${i}`} defaultValue={r.label} maxLength={30} placeholder={`Period ${r.period}`} aria-label={`Name of period ${r.period}`} /></td>
                    <td><input name={`start${i}`} type="time" defaultValue={r.start} aria-label={`Start of period ${r.period}`} /></td>
                    <td><input name={`end${i}`} type="time" defaultValue={r.end} aria-label={`End of period ${r.period}`} /></td>
                    <td>{r.isNew ? <span className="gmeta">-</span> : <input name={`remove${i}`} type="checkbox" aria-label={`Remove period ${r.period}`} />}</td></tr>))}</tbody></table></div>
              <p className="gmeta" style={{ margin: '.6rem 0', maxWidth: '64ch' }}>Change a time and every class in that period moves with it. To add a period, fill a “new” row. Periods cannot overlap, and a period that has classes in it cannot be removed.</p>
              <button className="btn small" type="submit">Save timings</button>
            </form>
          </div>
        </details>
      )}
      <form method="get" className="auth-form inline-form">
        <label>Section<select name="sectionId" defaultValue={f.sectionId ?? ''} required><option value="" disabled>Choose a section</option>{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.program_code} · semester {s.semester} · {s.name} ({s.year_label})</option>)}</select></label>
        <button className="btn small ghost" type="submit">Show</button>
      </form>
      {f.error && <p className="notice notice-error" role="alert">{f.error}</p>}

      {week?.data && periods.data && f.sectionId && (
        <>
          <div className="table-wrap tt"><table className="table tt-grid">
            <thead><tr><th>Period</th>{DAYS.map((d) => <th key={d}>{d}</th>)}</tr></thead>
            <tbody>{periods.data.map((p) => (
              <tr key={p.period}>
                <th scope="row">{p.label}<small>{hhmm(p.starts_at)}–{hhmm(p.ends_at)}</small></th>
                {DAYS.map((_, i) => {
                  const s = at(i + 1, p.period);
                  return <td key={i} className={s ? 'tt-full' : 'tt-empty'}>{s ? (
                    <div><strong>{s.course_code}</strong><small>{s.faculty_name}{s.room ? ` · ${s.room}` : ''}</small>
                      <form action={drop}><input type="hidden" name="college" value={college.collegeId} /><input type="hidden" name="slotId" value={s.id} /><input type="hidden" name="sectionId" value={f.sectionId} /><button className="tt-x" type="submit" aria-label={`Remove ${s.course_code} on ${DAYS[i]} ${p.label}`}>Remove</button></form></div>
                  ) : null}</td>;
                })}
              </tr>
            ))}</tbody>
          </table></div>

          <h2 className="page-h2">Place a period</h2>
          {detail?.data?.offerings.length === 0 ? <p className="notice" role="status">This section has no courses yet. <Link href={`/app/academics/classes/${f.sectionId}`}>Add courses and teachers first</Link>.</p> : (
            <form action={place} className="auth-form inline-form">
              <input type="hidden" name="college" value={college.collegeId} /><input type="hidden" name="sectionId" value={f.sectionId} />
              <label>Course<select name="offeringId" required defaultValue=""><option value="" disabled>Choose</option>{detail?.data?.offerings.map((o) => <option key={o.id} value={o.id}>{o.course_code} · {o.faculty_name} ({o.scheduled_periods}/{o.required_periods})</option>)}</select></label>
              <label>Day<select name="weekday" defaultValue="1">{DAYS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select></label>
              <label>Period<select name="period" defaultValue="1">{periods.data.map((p) => <option key={p.period} value={p.period}>{p.label}</option>)}</select></label>
              <label>Room<input name="room" placeholder="R-101" maxLength={40} /></label>
              <button className="btn small" type="submit">Place</button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
