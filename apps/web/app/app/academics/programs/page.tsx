import { redirect } from 'next/navigation';
import { api } from '../../../../lib/api';
import { hueOf } from '../../../../lib/academics';
import { getCollege } from '../../../../lib/context';

interface Degree { id: string; code: string; name: string; level: string; duration_years: number; streams: { id: string; code: string; stream: string; department_code: string | null; students: number }[] }
interface Dept { id: string; code: string; name: string }

const back = (kind: 'ok' | 'error', msg: string) => redirect(`/app/academics/programs?${kind}=${encodeURIComponent(msg)}`);

async function renameDegree(f: FormData): Promise<void> {
  'use server';
  const r = await api(`/v1/academics/degrees/${String(f.get('id'))}`, { method: 'PUT', collegeId: String(f.get('college')), body: { name: String(f.get('name') ?? '').trim() } });
  return back(r.ok ? 'ok' : 'error', r.ok ? 'Degree renamed.' : r.message ?? 'Could not rename the degree');
}
async function saveStream(f: FormData): Promise<void> {
  'use server';
  const r = await api(`/v1/academics/programs/${String(f.get('id'))}`, { method: 'PUT', collegeId: String(f.get('college')), body: { name: `${String(f.get('degreeName') ?? '').trim()} ${String(f.get('stream') ?? '').trim()}`.trim(), stream: String(f.get('stream') ?? '').trim() } });
  return back(r.ok ? 'ok' : 'error', r.ok ? 'Stream updated.' : r.message ?? 'Could not update the stream');
}

async function addDegree(f: FormData): Promise<void> {
  'use server';
  const r = await api('/v1/academics/degrees', { method: 'POST', collegeId: String(f.get('college')), body: {
    code: String(f.get('code')).trim().toUpperCase(), name: String(f.get('name')).trim(), level: String(f.get('level')), durationYears: Number(f.get('durationYears')) } });
  return r.ok ? back('ok', 'Degree added. Now add its streams.') : back('error', r.message ?? 'Could not add the degree');
}
async function addStream(f: FormData): Promise<void> {
  'use server';
  const dept = String(f.get('departmentId') ?? '');
  const r = await api('/v1/academics/streams', { method: 'POST', collegeId: String(f.get('college')), body: {
    degreeId: String(f.get('degreeId')), code: String(f.get('code')).trim().toUpperCase(), stream: String(f.get('stream')).trim(), departmentId: dept || undefined } });
  return r.ok ? back('ok', 'Stream added. It can now take admissions, classes and students.') : back('error', r.message ?? 'Could not add the stream');
}

export default async function Programs({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const college = await getCollege();
  if (!college) redirect('/app/academics');
  const [degrees, depts] = await Promise.all([
    api<Degree[]>('/v1/academics/degrees', { collegeId: college.collegeId }),
    api<Dept[]>('/v1/academics/departments', { collegeId: college.collegeId }),
  ]);
  const hidden = <input type="hidden" name="college" value={college.collegeId} />;
  const total = degrees.data?.reduce((n, d) => n + d.streams.length, 0) ?? 0;
  return (
    <div className="page wide-page">
      <h1>Programs and streams</h1>
      <p className="page-lede">Each degree has streams (branches). {degrees.data ? `${degrees.data.length} degrees, ${total} streams.` : ''} A new stream can take admissions, classes and students straight away.</p>
      {f.ok && <p className="notice" role="status">{f.ok}</p>}{f.error && <p className="notice notice-error" role="alert">{f.error}</p>}

      <div className="pickrow">
        <details className="gcard gform" style={{ margin: 0, flex: '1 1 26rem' }}>
          <summary>Add a stream</summary>
          <div className="gbody"><form action={addStream}>{hidden}
            <label>Degree<select name="degreeId" required defaultValue=""><option value="" disabled>Choose</option>{degrees.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label>Stream<input name="stream" placeholder="AI/ML" required maxLength={120} /></label>
            <label>Code<input name="code" placeholder="BAIML" pattern="[A-Za-z0-9]{2,12}" required /></label>
            <label>Department<select name="departmentId" defaultValue=""><option value="">None</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.code} · {d.name}</option>)}</select></label>
            <button className="btn small" type="submit">Add stream</button>
          </form></div>
        </details>
        <details className="gcard gform" style={{ margin: 0, flex: '1 1 26rem' }}>
          <summary>Add a degree</summary>
          <div className="gbody"><form action={addDegree}>{hidden}
            <label>Code<input name="code" placeholder="MSC" pattern="[A-Za-z0-9]{2,12}" required /></label>
            <label>Name<input name="name" placeholder="M.Sc" required maxLength={120} /></label>
            <label>Level<select name="level" defaultValue="postgraduate"><option value="diploma">Diploma</option><option value="undergraduate">Undergraduate</option><option value="postgraduate">Postgraduate</option><option value="doctoral">Doctoral</option><option value="certificate">Certificate</option></select></label>
            <label>Years<input name="durationYears" type="number" min={1} max={8} defaultValue={2} required /></label>
            <button className="btn small" type="submit">Add degree</button>
          </form></div>
        </details>
      </div>

      {!degrees.data ? <p className="notice notice-error" role="alert">{degrees.message}</p> : degrees.data.map((d) => (
        <section key={d.id} aria-label={d.name}>
          <h2 className="gsection">{d.name} <small>{d.level} · {d.duration_years} {d.duration_years === 1 ? 'year' : 'years'} · {d.streams.length} {d.streams.length === 1 ? 'stream' : 'streams'}</small></h2>
          <details style={{ marginBottom: '.5rem' }}><summary>Rename this degree</summary>
            <form action={renameDegree}><input type="hidden" name="college" value={college!.collegeId} /><input type="hidden" name="id" value={d.id} /><input name="name" defaultValue={d.name} required minLength={2} maxLength={160} aria-label={`New name for ${d.name}`} /> <button className="btn small" type="submit">Save</button></form></details>
          {d.streams.length === 0 ? <p className="notice" role="status">No streams yet. Add the first one above.</p> : (
            <div className="gcards">
              {d.streams.map((s) => (
                <div key={s.id} className="gcard" style={{ '--h': hueOf(d.level) } as React.CSSProperties}>
                  <span className="stack">
                    <span className="gcode">{s.code}</span>
                    <span className="gt">{s.stream}</span>
                    <span className="chips">{s.department_code && <span className="chip tint">{s.department_code}</span>}<span className="chip">{s.students.toLocaleString('en-IN')} students</span></span>
                    <details><summary>Edit</summary>
                      <form action={saveStream}><input type="hidden" name="college" value={college!.collegeId} /><input type="hidden" name="id" value={s.id} /><input type="hidden" name="degreeName" value={d.name} />
                        <label>Branch / stream<input name="stream" defaultValue={s.stream} required minLength={2} maxLength={120} /></label>
                        <button className="btn small" type="submit">Save</button></form>
                      <small>The program code stays the same.</small>
                    </details>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
