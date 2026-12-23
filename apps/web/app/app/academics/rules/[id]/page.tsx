import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Flash } from '../../../../../components/ops';
import { TableEditor } from '../../../../../components/TableEditor';
import { api } from '../../../../../lib/api';
import { getCollege } from '../../../../../lib/context';
import { date } from '../../../../../lib/format';

interface Rules {
  attendance: { minimumPercent: number; condonationFloor: number | null; countOnDuty: boolean; countApprovedLeave: boolean };
  internal: { midMax: number; labMax: number; internalMax: number; theoryMethod: string; higherWeight: number };
  external: { max: number }; pass: { minTotalPercent: number; minExternalPercent: number; minInternalPercent: number };
  grades: { min: number; grade: string; points: number }[]; sgpa: { creditBasis: string }; percentage: { offset: number; multiplier: number };
}
interface Detail { id: string; name: string; scope: string; batch: string | null; canEdit: boolean; canPublish: boolean; draft: { version: number; by: string | null; at: string } | null; published: { version: number; at: string | null; by: string | null; note: string | null } | null;
  editing: Rules; history: { version: number; status: string; at: string; by: string | null; note: string | null }[]; plain: string[] }
interface Sample { internal: number | null; outcome: { total: number; totalMax: number; percent: number; grade: string; points: number; passed: boolean; reasons: string[] } | null; attendance: { percent: number | null; standing: string } | null; sgpaIfOnlyThis: number | null; cgpaPercent: number | null }
interface Recalc { students: number; coursesChanged: number; semestersChanged: number; applied: boolean }

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const num = (f: FormData, k: string) => Number(str(f, k));
const go = (id: string, q: string): never => redirect(`/app/academics/rules/${id}?${q}`);

function readRules(f: FormData): Rules {
  const n = Number(f.get('rows:grades') ?? 0);
  const grades = Array.from({ length: n }, (_, i) => ({ min: str(f, `t:grades:${i}:min`), grade: str(f, `t:grades:${i}:grade`), points: str(f, `t:grades:${i}:points`) })).filter((g) => g.min || g.grade || g.points).map((g) => ({ min: Number(g.min), grade: g.grade, points: Number(g.points) }));
  const floor = str(f, 'condonationFloor');
  return {
    attendance: { minimumPercent: num(f, 'minimumPercent'), condonationFloor: floor === '' ? null : Number(floor), countOnDuty: f.get('countOnDuty') === 'on', countApprovedLeave: f.get('countApprovedLeave') === 'on' },
    internal: { midMax: num(f, 'midMax'), labMax: num(f, 'labMax'), internalMax: num(f, 'internalMax'), theoryMethod: str(f, 'theoryMethod'), higherWeight: num(f, 'higherWeight') },
    external: { max: num(f, 'externalMax') }, pass: { minTotalPercent: num(f, 'minTotalPercent'), minExternalPercent: num(f, 'minExternalPercent'), minInternalPercent: num(f, 'minInternalPercent') },
    grades, sgpa: { creditBasis: str(f, 'creditBasis') }, percentage: { offset: num(f, 'offset'), multiplier: num(f, 'multiplier') },
  };
}

async function work(f: FormData): Promise<void> {
  'use server';
  const id = str(f, 'id'); const college = str(f, 'college'); const intent = str(f, 'intent');
  if (intent === 'discard') { const r = await api(`/v1/rules/${id}/draft`, { method: 'DELETE', collegeId: college }); redirect(r.ok ? '/app/academics/rules?ok=Draft discarded.' : `/app/academics/rules/${id}?error=${encodeURIComponent(r.message ?? 'Could not discard')}`); }
  const s = await api(`/v1/rules/${id}/draft`, { method: 'PUT', collegeId: college, body: readRules(f) });
  if (!s.ok) go(id, `error=${encodeURIComponent(s.message ?? 'Could not save the draft')}`);
  if (intent === 'save') go(id, 'ok=Draft saved. It is not in force until it is published.');
  const p = await api(`/v1/rules/${id}/publish`, { method: 'POST', collegeId: college, body: { note: str(f, 'note') } });
  go(id, p.ok ? 'ok=Published. New marks, attendance and shortage lists use these rules now. Stored results change only when you recalculate them below.' : `error=${encodeURIComponent(p.message ?? 'Could not publish')}`);
}
async function tryIt(f: FormData): Promise<void> {
  'use server';
  const id = str(f, 'id'); const v = (k: string) => (str(f, k) === '' ? undefined : Number(str(f, k)));
  const r = await api<Sample>(`/v1/rules/${id}/try`, { method: 'POST', collegeId: str(f, 'college'), body: { isLab: f.get('isLab') === 'on', mid1: v('mid1') ?? null, mid2: v('mid2') ?? null, lab: v('lab') ?? null, external: v('external') ?? 0, credits: v('credits') ?? 3, attended: v('attended'), held: v('held') } });
  go(id, r.ok && r.data ? `calc=${encodeURIComponent(JSON.stringify(r.data))}#try` : `error=${encodeURIComponent(r.message ?? 'Could not calculate')}#try`);
}
async function recalc(f: FormData): Promise<void> {
  'use server';
  const id = str(f, 'id'); const apply = str(f, 'intent') === 'apply';
  const r = await api<Recalc>('/v1/rules/recalculate', { method: 'POST', collegeId: str(f, 'college'), body: { programId: str(f, 'programId'), academicYearId: str(f, 'academicYearId'), apply } });
  go(id, r.ok && r.data ? `rc=${encodeURIComponent(JSON.stringify(r.data))}#apply` : `error=${encodeURIComponent(r.message ?? 'Could not recalculate')}#apply`);
}

const STANDING: Record<string, string> = { ok: 'Meets the minimum', condonable: 'Short, can be condoned', detained: 'Detained' };

export default async function RuleSet({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; calc?: string; rc?: string }> }) {
  const { id } = await params; const q = await searchParams; const college = await getCollege(); if (!college) notFound();
  const [res, programs, years] = await Promise.all([api<Detail>(`/v1/rules/${id}`, { collegeId: college.collegeId }), api<{ id: string; code: string; name: string }[]>('/v1/academics/programs', { collegeId: college.collegeId }), api<{ id: string; label: string }[]>('/v1/academics/years', { collegeId: college.collegeId })]);
  if (res.status === 404) notFound();
  if (!res.data) return <div className="page"><h1>Rule set</h1><p className="notice" role="alert">{res.message ?? 'Could not load this rule set.'}</p></div>;
  const d = res.data; const r = d.editing; const editable = d.canEdit;
  const calc = q.calc ? (JSON.parse(q.calc) as Sample) : null; const rc = q.rc ? (JSON.parse(q.rc) as Recalc) : null;
  const hid = <><input type="hidden" name="id" value={d.id} /><input type="hidden" name="college" value={college.collegeId} /></>;
  const dis = !editable;
  return (
    <div className="page wide-page rl">
      <div className="page-head"><div><p className="rp-auth"><Link href="/app/academics/rules">Rules and formulas</Link> · {d.scope} · {d.batch ? `${d.batch} batch onwards` : 'every batch'}</p><h1>{d.name}</h1>
        <p className="page-lede">{d.published ? `Version ${d.published.version} is in force${d.published.at ? `, published ${date(d.published.at)}${d.published.by ? ` by ${d.published.by}` : ''}` : ''}.` : 'Nothing is published yet, so the standard rules are in force.'}{d.draft ? ` A draft (version ${d.draft.version}) is waiting${d.draft.by ? `, last saved by ${d.draft.by}` : ''}.` : ''}</p></div></div>
      <Flash ok={q.ok} error={q.error} />
      {!editable && <p className="notice" role="status">You can read these rules but not change them. A head of department can edit rules for their own programs.</p>}

      <form action={work}>{hid}
        <section className="rl-sec"><h2>Attendance</h2>
          <p className="rl-help">Attendance % is classes attended divided by classes held, across the semester’s courses. Students below the minimum appear on the shortage list.</p>
          <div className="ex-fields">
            <label>Minimum attendance (%)<input name="minimumPercent" type="number" min={0} max={100} step="0.1" defaultValue={r.attendance.minimumPercent} required disabled={dis} /></label>
            <label>Condonation band starts at (%)<small>Between this and the minimum, a student may sit exams with permission. Empty means no such band.</small><input name="condonationFloor" type="number" min={0} max={100} step="0.1" defaultValue={r.attendance.condonationFloor ?? ''} disabled={dis} /></label>
            <label className="ex-check"><input type="checkbox" name="countOnDuty" defaultChecked={r.attendance.countOnDuty} disabled={dis} /> On-duty days count as present</label>
            <label className="ex-check"><input type="checkbox" name="countApprovedLeave" defaultChecked={r.attendance.countApprovedLeave} disabled={dis} /> Approved leave counts as present</label>
          </div></section>

        <section className="rl-sec"><h2>Internal marks</h2>
          <p className="rl-help">Two mid-term tests are combined into the internal mark. A lab course uses its lab mark.</p>
          <div className="ex-fields">
            <label>Each mid-term test is out of<input name="midMax" type="number" min={1} max={100} step="0.5" defaultValue={r.internal.midMax} required disabled={dis} /></label>
            <label>Lab internal is out of<input name="labMax" type="number" min={1} max={100} step="0.5" defaultValue={r.internal.labMax} required disabled={dis} /></label>
            <label>Internal marks are out of<input name="internalMax" type="number" min={1} max={100} step="0.5" defaultValue={r.internal.internalMax} required disabled={dis} /></label>
            <label>How the two tests combine<select name="theoryMethod" defaultValue={r.internal.theoryMethod} disabled={dis}><option value="average">Average of the two tests</option><option value="best_of_two">The better of the two tests</option><option value="best_weighted">Weighted: the better test counts more</option></select></label>
            <label>Weight of the better test (%)<small>Used for “weighted” only. The other test gets the rest.</small><input name="higherWeight" type="number" min={0} max={100} step="1" defaultValue={r.internal.higherWeight} disabled={dis} /></label>
          </div></section>

        <section className="rl-sec"><h2>End-semester exam and passing</h2>
          <div className="ex-fields">
            <label>End-semester marks are out of<input name="externalMax" type="number" min={1} max={100} step="0.5" defaultValue={r.external.max} required disabled={dis} /></label>
            <label>Pass mark overall (%)<input name="minTotalPercent" type="number" min={0} max={100} step="0.5" defaultValue={r.pass.minTotalPercent} required disabled={dis} /></label>
            <label>Pass mark in the end-semester exam (%)<input name="minExternalPercent" type="number" min={0} max={100} step="0.5" defaultValue={r.pass.minExternalPercent} required disabled={dis} /></label>
            <label>Pass mark in internals (%)<small>0 means no separate minimum.</small><input name="minInternalPercent" type="number" min={0} max={100} step="0.5" defaultValue={r.pass.minInternalPercent} required disabled={dis} /></label>
          </div></section>

        <section className="rl-sec"><h2>Grade scale</h2>
          <p className="rl-help">A passed course gets the highest grade whose starting percentage its total reaches. A failed course always gets the lowest grade. One row must start at 0.</p>
          {editable ? <TableEditor name="grades" noun="grade" columns={[{ key: 'min', label: 'From (% of total)' }, { key: 'grade', label: 'Grade' }, { key: 'points', label: 'Grade points' }]} initial={[...r.grades].sort((a, b) => b.min - a.min).map((g) => ({ min: String(g.min), grade: g.grade, points: String(g.points) }))} />
            : <div className="table-wrap"><table className="table"><thead><tr><th>From</th><th>Grade</th><th className="num">Points</th></tr></thead><tbody>{[...r.grades].sort((a, b) => b.min - a.min).map((g) => <tr key={g.grade}><td>{g.min}%</td><td>{g.grade}</td><td className="num">{g.points}</td></tr>)}</tbody></table></div>}
        </section>

        <section className="rl-sec"><h2>SGPA, CGPA and percentage</h2>
          <div className="ex-fields">
            <label>SGPA is divided by<select name="creditBasis" defaultValue={r.sgpa.creditBasis} disabled={dis}><option value="registered">All registered credits</option><option value="earned">Credits earned (courses passed)</option></select></label>
            <label>Percentage = (CGPA minus)<input name="offset" type="number" min={0} max={10} step="0.05" defaultValue={r.percentage.offset} required disabled={dis} /></label>
            <label>times<input name="multiplier" type="number" min={1} max={100} step="0.05" defaultValue={r.percentage.multiplier} required disabled={dis} /></label>
          </div>
          <p className="rl-help">Universities quote different conversions, for example CGPA × 10, (CGPA − 0.75) × 10 or (CGPA − 0.5) × 10. Use the one in your university’s regulations. CGPA itself is every semester’s SGPA weighted by credits.</p></section>

        {editable && (
          <div className="rl-bar"><button className="btn small ghost" name="intent" value="save" type="submit">Save draft</button>
            {d.canPublish && <><label className="grow" style={{ margin: 0 }}><span className="sr-only">Note for the published version</span><input name="note" maxLength={300} placeholder="Note for the record, for example: as per R26 regulations" style={{ width: '100%' }} /></label><button className="btn small" name="intent" value="publish" type="submit">Save and publish</button></>}
            {d.draft && <button className="btn small ghost" name="intent" value="discard" type="submit" formNoValidate>Discard draft</button>}
            {!d.canPublish && <span className="ex-hint">A draft takes effect once the Principal or Registrar publishes it.</span>}</div>)}
      </form>

      <section className="rl-sec" id="try"><h2>Try the formulas</h2>
        <p className="rl-help">Type sample marks to see exactly what these rules (the draft, if there is one) would give. Nothing is saved.</p>
        <form action={tryIt}>{hid}
          <div className="ex-fields">
            <label>Mid-term test 1<input name="mid1" type="number" min={0} step="0.5" /></label><label>Mid-term test 2<input name="mid2" type="number" min={0} step="0.5" /></label>
            <label>Lab internal mark<input name="lab" type="number" min={0} step="0.5" /></label><label className="ex-check"><input type="checkbox" name="isLab" /> This is a lab course</label>
            <label>End-semester marks<input name="external" type="number" min={0} step="0.5" required /></label><label>Credits<input name="credits" type="number" min={0.5} step="0.5" defaultValue={3} /></label>
            <label>Classes attended<input name="attended" type="number" min={0} /></label><label>Classes held<input name="held" type="number" min={0} /></label>
          </div>
          <div className="ex-actions"><button className="btn small" type="submit">Calculate</button></div></form>
        {calc && (
          <dl className="rl-result">
            <div><dt>Internal</dt><dd>{calc.internal ?? 'Needs both tests'}</dd></div>
            {calc.outcome && <><div><dt>Total</dt><dd>{calc.outcome.total} / {calc.outcome.totalMax}</dd></div><div><dt>Percentage</dt><dd>{calc.outcome.percent}%</dd></div><div><dt>Grade</dt><dd>{calc.outcome.grade} ({calc.outcome.points})</dd></div>
              <div className={calc.outcome.passed ? 'good' : 'bad'}><dt>Result</dt><dd>{calc.outcome.passed ? 'Pass' : 'Fail'}</dd></div></>}
            {calc.sgpaIfOnlyThis !== null && <div><dt>SGPA, this course only</dt><dd>{calc.sgpaIfOnlyThis}</dd></div>}{calc.cgpaPercent !== null && <div><dt>As a percentage</dt><dd>{calc.cgpaPercent}%</dd></div>}
            {calc.attendance && <div className={calc.attendance.standing === 'ok' ? 'good' : 'bad'}><dt>Attendance {calc.attendance.percent ?? '-'}%</dt><dd>{STANDING[calc.attendance.standing]}</dd></div>}
          </dl>)}
        {calc?.outcome && !calc.outcome.passed && <p className="notice" role="status">{calc.outcome.reasons.join('. ')}.</p>}
      </section>

      {d.published && (
        <section className="rl-sec" id="apply"><h2>Apply to results already stored</h2>
          <p className="rl-help">Publishing changes what is calculated from now on. To bring existing results in line, recalculate a program and year. Only courses with both internal and end-semester marks change. Check first: it shows what would change without changing anything.</p>
          <form action={recalc}>{hid}
            <div className="ex-fields"><label>Program<select name="programId" required defaultValue=""><option value="" disabled>Choose</option>{programs.data?.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
              <label>Academic year<select name="academicYearId" required defaultValue=""><option value="" disabled>Choose</option>{years.data?.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</select></label></div>
            <div className="ex-actions"><button className="btn small ghost" name="intent" value="check" type="submit">Check what would change</button>{d.canPublish && <button className="btn small" name="intent" value="apply" type="submit">Recalculate now</button>}</div></form>
          {rc && <p className={`notice ${rc.applied ? '' : 'notice-error'}`} role="status">{rc.applied ? 'Recalculated: ' : 'Would change: '}{rc.coursesChanged} course {rc.coursesChanged === 1 ? 'result' : 'results'} and {rc.semestersChanged} semester {rc.semestersChanged === 1 ? 'result' : 'results'}, across {rc.students} students.{!rc.applied && d.canPublish ? ' Nothing has been changed yet.' : ''}</p>}
        </section>)}

      <section className="rl-sec"><h2>In plain words</h2><ul className="rl-plain">{d.plain.map((x) => <li key={x}>{x}</li>)}</ul></section>
      <section className="rl-sec"><h2>History</h2>
        <ol className="rp-hist">{d.history.map((h) => <li key={h.version}><b>Version {h.version}</b> · {h.status === 'published' ? 'in force' : h.status}{h.by ? ` · ${h.by}` : ''}{h.note ? ` · “${h.note}”` : ''}<span>{date(h.at)}</span></li>)}</ol></section>
    </div>
  );
}
