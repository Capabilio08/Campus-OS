import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '../../../../lib/api';
import { COURSE_TYPES } from '../../../../lib/academics';
import { getCollege } from '../../../../lib/context';
import { getAccess } from '../../../../lib/access';

interface Dept { id: string; code: string; name: string }
interface Course { id: string; code: string; title: string; department_code: string | null; credits: string; lecture_hours: number; tutorial_hours: number; practical_hours: number; course_type: string }

const TYPE_HUE: Record<string, string> = { core: '#5b6dff', elective: '#8a6cff', lab: '#19b394', project: '#f5a524', audit: '#8a94b8' };
const back = (kind: 'ok' | 'error', msg: string) => redirect(`/app/academics/courses?${kind}=${encodeURIComponent(msg)}`);
const num = (v: FormDataEntryValue | null) => Number(v ?? 0);

async function addDept(f: FormData): Promise<void> {
  'use server';
  const r = await api('/v1/academics/departments', { method: 'POST', collegeId: String(f.get('college')), body: { code: String(f.get('code')).trim().toUpperCase(), name: String(f.get('name')).trim() } });
  return r.ok ? back('ok', 'Department added.') : back('error', r.message ?? 'Could not add the department');
}
async function saveCourse(f: FormData): Promise<void> {
  'use server';
  const v = (k: string) => String(f.get(k) ?? '').trim();
  const r = await api(`/v1/academics/courses/${v('id')}`, { method: 'PUT', collegeId: v('college'), body: { title: v('title'), credits: Number(f.get('credits')), courseType: v('courseType') } });
  redirect(`/app/academics/courses?${r.ok ? 'ok=Course updated.' : `error=${encodeURIComponent(r.message ?? 'Could not update the course')}`}`);
}
async function saveDept(f: FormData): Promise<void> {
  'use server';
  const r = await api(`/v1/academics/departments/${String(f.get('id'))}`, { method: 'PUT', collegeId: String(f.get('college')), body: { name: String(f.get('name') ?? '').trim() } });
  redirect(`/app/academics/courses?${r.ok ? 'ok=Department renamed.' : `error=${encodeURIComponent(r.message ?? 'Could not rename the department')}`}`);
}

async function addCourse(f: FormData): Promise<void> {
  'use server';
  const dept = String(f.get('departmentId') ?? '');
  const r = await api('/v1/academics/courses', { method: 'POST', collegeId: String(f.get('college')), body: {
    code: String(f.get('code')).trim().toUpperCase(), title: String(f.get('title')).trim(), departmentId: dept || undefined, credits: num(f.get('credits')),
    lectureHours: num(f.get('lectureHours')), tutorialHours: num(f.get('tutorialHours')), practicalHours: num(f.get('practicalHours')), courseType: String(f.get('courseType')) } });
  return r.ok ? back('ok', 'Course added.') : back('error', r.message ?? 'Could not add the course');
}

export default async function Courses({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; q?: string; type?: string }> }) {
  const f = await searchParams;
  const college = await getCollege();
  if (!college) redirect('/app/academics');
  if (!(await getAccess(college.collegeId)).has('acad.manage')) redirect('/app/academics');
  const [depts, courses] = await Promise.all([
    api<Dept[]>('/v1/academics/departments', { collegeId: college.collegeId }),
    api<Course[]>(`/v1/academics/courses${f.q ? `?q=${encodeURIComponent(f.q)}` : ''}`, { collegeId: college.collegeId }),
  ]);
  const hidden = <input type="hidden" name="college" value={college.collegeId} />;
  const shown = (courses.data ?? []).filter((c) => !f.type || c.course_type === f.type);
  const link = (type?: string) => `/app/academics/courses?${new URLSearchParams({ ...(f.q ? { q: f.q } : {}), ...(type ? { type } : {}) })}`;
  return (
    <div className="page wide-page">
      <h1>Courses</h1>
      <p className="page-lede">The catalogue of every course the college teaches. Hours per week decide how many timetable periods a class needs.</p>
      <details className="gcard gform">
        <summary>Add a course</summary>
        <div className="gbody"><form action={addCourse}>{hidden}
          <label>Code<input name="code" placeholder="CS301" pattern="[A-Za-z0-9-]{2,20}" required /></label>
          <label className="grow">Title<input name="title" required maxLength={200} /></label>
          <label>Department<select name="departmentId" defaultValue=""><option value="">None</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.code} · {d.name}</option>)}</select></label>
          <label>Type<select name="courseType" defaultValue="core">{COURSE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
          <label>Credits<input name="credits" type="number" step="0.5" min="0" max="30" defaultValue={3} required /></label>
          <label>Lecture hrs<input name="lectureHours" type="number" min="0" max="20" defaultValue={3} /></label>
          <label>Tutorial hrs<input name="tutorialHours" type="number" min="0" max="20" defaultValue={0} /></label>
          <label>Practical hrs<input name="practicalHours" type="number" min="0" max="20" defaultValue={0} /></label>
          <button className="btn small" type="submit">Add course</button>
        </form></div>
      </details>
      <details className="gcard gform">
        <summary>Add a department</summary>
        <div className="gbody"><form action={addDept}>{hidden}
          <label>Code<input name="code" placeholder="CSE" pattern="[A-Za-z0-9]{2,12}" required /></label>
          <label className="grow">Name<input name="name" placeholder="Computer Science and Engineering" required /></label>
          <button className="btn small" type="submit">Add department</button>
        </form></div>
      </details>
      {f.ok && <p className="notice" role="status">{f.ok}</p>}{f.error && <p className="notice notice-error" role="alert">{f.error}</p>}

      <form method="get" className="filters">
        {f.type && <input type="hidden" name="type" value={f.type} />}
        <label>Search<input name="q" defaultValue={f.q} placeholder="Code or title" /></label>
        <button className="btn small" type="submit">Search</button>
      </form>
      <div className="pickrow" aria-label="Course type">
        <Link className={f.type ? 'pill-opt' : 'pill-opt on'} href={link()}>All</Link>
        {COURSE_TYPES.map((t) => <Link key={t} className={f.type === t ? 'pill-opt on' : 'pill-opt'} href={link(t)}>{t}</Link>)}
      </div>

      {!courses.ok ? <p className="notice notice-error" role="alert">{courses.message}</p> : shown.length === 0 ? <p className="notice" role="status">No courses match. Add one below.</p> : (
        <div className="gcards wide">
          {shown.map((c) => (
            <div key={c.id} className="gcard" style={{ '--h': TYPE_HUE[c.course_type] ?? '#5b6dff' } as React.CSSProperties}>
              <span className="stack">
                <span className="gcode">{c.code}</span>
                <span className="gt">{c.title}</span>
                <span className="chips">
                  <span className="chip tint">{c.course_type}</span><span className="chip">{Number(c.credits)} credits</span>
                  <span className="chip">L-T-P {c.lecture_hours}-{c.tutorial_hours}-{c.practical_hours}</span>{c.department_code && <span className="chip">{c.department_code}</span>}
                </span>
                <details><summary>Edit</summary>
                  <form action={saveCourse}><input type="hidden" name="college" value={college.collegeId} /><input type="hidden" name="id" value={c.id} />
                    <label>Title<input name="title" defaultValue={c.title} required maxLength={160} /></label>
                    <label>Credits<input name="credits" type="number" step="0.5" min={0.5} max={30} defaultValue={Number(c.credits)} required /></label>
                    <label>Type<select name="courseType" defaultValue={c.course_type}>{COURSE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
                    <button className="btn small" type="submit">Save</button></form>
                  <small>The course code stays the same.</small>
                </details>
              </span>
            </div>
          ))}
        </div>
      )}


      <h2 className="gsection">Departments <small>{depts.data?.length ?? 0}</small></h2>
      <div className="pickrow">{depts.data?.map((d) => <span key={d.id} className="pill-opt" title={d.name}><b>{d.code}</b> {d.name}
        <details style={{ display: 'inline' }}><summary style={{ display: 'inline', cursor: 'pointer' }}> rename</summary>
          <form action={saveDept}><input type="hidden" name="college" value={college.collegeId} /><input type="hidden" name="id" value={d.id} /><input name="name" defaultValue={d.name} required minLength={2} maxLength={160} aria-label={`New name for ${d.code}`} /> <button className="btn small" type="submit">Save</button></form></details></span>)}{depts.data?.length === 0 && <p className="notice" role="status">None yet.</p>}</div>
    </div>
  );
}
