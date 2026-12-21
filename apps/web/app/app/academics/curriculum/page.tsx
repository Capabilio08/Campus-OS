import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '../../../../lib/api';
import { hueOf } from '../../../../lib/academics';
import { getCollege } from '../../../../lib/context';
import { getAccess } from '../../../../lib/access';
import { CURRICULUM_TEMPLATE, curriculumRows } from '../../../../lib/csv';
import { TableSearch } from '../../../../components/TableSearch';

interface Degree { id: string; code: string; name: string; level: string; streams: { id: string; code: string; stream: string; students: number }[] }
interface Plan { totalCredits: number; semesters: { semester: number; credits: number; courses: { entry_id: string; code: string; title: string; credits: number; course_type: string; is_elective: boolean }[] }[] }
interface Overview { programId: string; code: string; name: string; regulation: string; courses: number; credits: number; semesters: number }
interface Course { id: string; code: string; title: string; credits: string }

const MAX_FILE_BYTES = 512 * 1024;
const REGULATION = /^[A-Z0-9-]{2,12}$/;
const url = (degree: string, programId?: string, regulation?: string, extra = '') =>
  `/app/academics/curriculum?degree=${degree}${programId ? `&programId=${programId}` : ''}${regulation ? `&regulation=${encodeURIComponent(regulation)}` : ''}${extra}`;

async function upload(f: FormData): Promise<void> {
  'use server';
  const regulation = String(f.get('regulation')).trim().toUpperCase(); const programId = String(f.get('programId') ?? '');
  const base = '/app/academics/curriculum';
  const fail = (m: string) => redirect(`${base}?${REGULATION.test(regulation) ? `regulation=${encodeURIComponent(regulation)}&` : ''}error=${encodeURIComponent(m)}`);
  if (!REGULATION.test(regulation)) return fail('Name the regulation with 2 to 12 letters, digits or dashes, for example R26.');
  const file = f.get('file');
  if (!(file instanceof File) || file.size === 0) return fail('Choose a CSV file first.');
  if (file.size > MAX_FILE_BYTES) return fail('That file is too large. Keep it under 500 KB.');
  const parsed = curriculumRows(await file.text());
  if ('error' in parsed) return fail(parsed.error);
  const college = String(f.get('college'));
  if (programId) { // one branch chosen: every row goes to it, whatever the file's branch column says
    const res = await api<{ placed: number; newCourses: number }>('/v1/academics/curriculum/import', { method: 'POST', collegeId: college, body: { programId, regulation, rows: parsed.rows.map(({ branch: _b, ...r }) => r) } });
    if (!res.ok || !res.data) return fail(res.message ?? 'The upload failed. Nothing was saved.');
    redirect(`${base}?regulation=${encodeURIComponent(regulation)}&ok=${encodeURIComponent(`${res.data.placed} courses placed in ${regulation}.${res.data.newCourses ? ` ${res.data.newCourses} new courses added to the catalogue.` : ''}`)}`);
  }
  const missing = parsed.rows.findIndex((r) => !r.branch);
  if (missing >= 0) return fail(`Line ${missing + 2} has no branch. Fill the branch column with the branch code (for example BCSE) on every row, or choose one branch above.`);
  const res = await api<{ placed: number; newCourses: number; branches: { code: string; courses: number }[] }>('/v1/academics/curriculum/import-all', { method: 'POST', collegeId: college, body: { regulation, rows: parsed.rows } });
  if (!res.ok || !res.data) return fail(res.message ?? 'The upload failed. Nothing was saved.');
  const per = res.data.branches.map((x) => `${x.code} ${x.courses}`).join(', ');
  redirect(`${base}?regulation=${encodeURIComponent(regulation)}&ok=${encodeURIComponent(`${regulation} loaded for ${res.data.branches.length} ${res.data.branches.length === 1 ? 'branch' : 'branches'} (${per}).${res.data.newCourses ? ` ${res.data.newCourses} new courses added to the catalogue.` : ''}`)}`);
}
async function remove(f: FormData): Promise<void> {
  'use server';
  await api(`/v1/academics/curriculum/${String(f.get('entryId'))}`, { method: 'DELETE', collegeId: String(f.get('college')) });
  redirect(url(String(f.get('degree')), String(f.get('programId')), String(f.get('regulation'))));
}
async function addOne(f: FormData): Promise<void> {
  'use server';
  const degree = String(f.get('degree')); const p = String(f.get('programId')); const r = String(f.get('regulation'));
  const res = await api('/v1/academics/curriculum', { method: 'POST', collegeId: String(f.get('college')), body: { programId: p, regulation: r, semester: Number(f.get('semester')), courseId: String(f.get('courseId')), isElective: f.get('isElective') === 'on' } });
  redirect(url(degree, p, r, res.ok ? '' : `&error=${encodeURIComponent(res.message ?? 'Could not add')}`));
}

export default async function Curriculum({ searchParams }: { searchParams: Promise<{ degree?: string; programId?: string; regulation?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const college = await getCollege();
  if (!college) redirect('/app/academics');
  if (!(await getAccess(college.collegeId)).has('acad.manage')) redirect('/app/academics');
  const c = college.collegeId;
  const [degRes, overview] = await Promise.all([api<Degree[]>('/v1/academics/degrees', { collegeId: c }), api<Overview[]>('/v1/academics/curriculum/overview', { collegeId: c })]);
  const degs = degRes.data ?? [];
  const degreeOf = new Map(degs.flatMap((d) => d.streams.map((st) => [st.id, d.id] as const)));
  const branches = degs.flatMap((d) => d.streams.map((st) => ({ id: st.id, code: st.code, label: `${st.code} · ${d.name} ${st.stream}` })));
  const degree = degs.find((d) => d.id === f.degree);
  const stream = degree?.streams.find((s) => s.id === f.programId);
  const regulation = stream ? f.regulation?.trim().toUpperCase() : undefined;
  const [regs, plan, courses] = stream ? await Promise.all([
    api<string[]>(`/v1/academics/curriculum/regulations?programId=${stream.id}`, { collegeId: c }),
    regulation ? api<Plan>(`/v1/academics/curriculum?programId=${stream.id}&regulation=${encodeURIComponent(regulation)}`, { collegeId: c }) : Promise.resolve(null),
    api<Course[]>('/v1/academics/courses', { collegeId: c }),
  ]) : [null, null, null];
  const hue = { '--h': degree ? hueOf(degree.level) : '#5b6dff' } as React.CSSProperties;
  const hidden = degree && stream && (
    <><input type="hidden" name="college" value={c} /><input type="hidden" name="degree" value={degree.id} /><input type="hidden" name="programId" value={stream.id} /></>
  );

  return (
    <div className="page wide-page">
      <h1>Curriculum</h1>
      <p className="page-lede">Upload a regulation once for every branch, then browse each branch’s course plan below.</p>
      {f.ok && <p className="notice" role="status">{f.ok}</p>}{f.error && <p className="notice notice-error" role="alert">{f.error}</p>}

      <details className="gcard gform" style={hue} open>
        <summary>Upload a curriculum</summary>
        <div className="gbody">
          <form action={upload}>
            <input type="hidden" name="college" value={c} />
            <label>Regulation<input name="regulation" defaultValue={f.regulation} placeholder="R26" pattern="[A-Za-z0-9-]{2,12}" required /></label>
            <label>Branch<select name="programId" defaultValue=""><option value="">Every branch named in the file</option>{branches.map((b) => <option key={b.id} value={b.id}>Only {b.label}</option>)}</select></label>
            <label className="grow">Curriculum file (CSV)<input name="file" type="file" accept=".csv,text/csv" required /></label>
            <button className="btn" type="submit">Upload</button>
          </form>
          <p className="gmeta" style={{ marginTop: '.8rem', maxWidth: '70ch' }}>
            One row per course per branch. Put the branch code (for example <b>BCSE</b>) in the <b>branch</b> column and the file fills every branch at once. Only <b>branch</b>, <b>semester</b> and <b>code</b> are required.
            A course code already in the Courses catalogue is reused, so a course shared by several branches is written in full once and just its code after that. A new code needs <b>title</b> and <b>credits</b>.
            Uploading a regulation again moves courses to the semester in the file. If any row is wrong, nothing is saved.{' '}
            <a className="link" download="curriculum-template.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(CURRICULUM_TEMPLATE)}`}>Download the template</a>
          </p>
          <p className="gmeta">Branch codes: {branches.map((b) => b.code).join(', ') || 'none yet. Add branches under Programs and streams.'}</p>
        </div>
      </details>

      {overview.data && overview.data.length > 0 && (
        <>
          <h2 className="gsection">Loaded curricula <small>{overview.data.length} {overview.data.length === 1 ? 'plan' : 'plans'}</small></h2>
          <TableSearch target="curricula-table" placeholder="Find a regulation or branch" />
          <div className="table-wrap" id="curricula-table"><table className="table"><thead><tr><th>Regulation</th><th>Branch</th><th className="num">Semesters</th><th className="num">Courses</th><th className="num">Credits</th><th /></tr></thead>
            <tbody>{overview.data.map((o) => (
              <tr key={`${o.programId}-${o.regulation}`}><td><b>{o.regulation}</b></td><td>{o.code} · {o.name}</td><td className="num">{o.semesters}</td><td className="num">{o.courses}</td><td className="num">{o.credits}</td>
                <td><Link className="btn small ghost" href={url(degreeOf.get(o.programId) ?? '', o.programId, o.regulation)}>View</Link></td></tr>))}</tbody></table></div>
        </>
      )}

      <h2 className="gsection">1. Degree</h2>
      <div className="pickrow">
        {degs.filter((d) => d.streams.length > 0).map((d) => <Link key={d.id} href={url(d.id)} className={d.id === degree?.id ? 'pill-opt on' : 'pill-opt'}>{d.name}</Link>)}
      </div>

      {degree && (
        <>
          <h2 className="gsection">2. Stream <small>{degree.name}</small></h2>
          <div className="gcards">
            {degree.streams.map((s) => (
              <Link key={s.id} href={url(degree.id, s.id)} className="gcard" style={{ '--h': hueOf(degree.level), outline: s.id === stream?.id ? '2px solid var(--ink)' : undefined } as React.CSSProperties} aria-current={s.id === stream?.id ? 'true' : undefined}>
                <span className="stack"><span className="gcode">{s.code}</span><span className="gt">{s.stream}</span></span>
              </Link>
            ))}
          </div>
        </>
      )}

      {degree && stream && (
        <>
          <h2 className="gsection">3. Regulation <small>{stream.stream}</small></h2>
          <div className="pickrow">
            {regs?.data?.map((r) => <Link key={r} href={url(degree.id, stream.id, r)} className={r === regulation ? 'pill-opt on' : 'pill-opt'}>{r}</Link>)}
            {regs?.data?.length === 0 && <p className="notice" role="status">No regulation uploaded for this stream yet.</p>}
          </div>

        </>
      )}

      {degree && stream && regulation && plan?.data && (
        <>
          <h2 className="gsection">{stream.stream} · {regulation} <small>{plan.data.totalCredits} credits across {plan.data.semesters.length} {plan.data.semesters.length === 1 ? 'semester' : 'semesters'}</small></h2>
          {plan.data.semesters.length === 0 && <p className="notice" role="status">Nothing in {regulation} yet. Upload a file at the top of the page, or add a course below.</p>}
          <details className="gcard gform">
            <summary>Add one course to {regulation}</summary>
            <div className="gbody"><form action={addOne}>{hidden}<input type="hidden" name="regulation" value={regulation} />
              <label>Semester<input name="semester" type="number" min={1} max={12} defaultValue={1} required /></label>
              <label className="grow">Course<select name="courseId" required defaultValue=""><option value="" disabled>Choose</option>{courses?.data?.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.title} ({x.credits})</option>)}</select></label>
              <label><span>Elective</span><input name="isElective" type="checkbox" /></label>
              <button className="btn small" type="submit">Add</button>
            </form></div>
          </details>
          <div className="sem-grid">
            {plan.data.semesters.map((s) => (
              <section key={s.semester} className="gcard" style={hue} aria-label={`Semester ${s.semester}`}>
                <div className="sem-head"><h3>Semester {s.semester}</h3><span className="chip tint">{s.credits} credits</span></div>
                {s.courses.map((x) => (
                  <div key={x.entry_id} className="mini">
                    <b>{x.title}</b>
                    <form action={remove}>{hidden}<input type="hidden" name="regulation" value={regulation} /><input type="hidden" name="entryId" value={x.entry_id} /><button className="btn small ghost" type="submit" aria-label={`Remove ${x.code}`}>Remove</button></form>
                    <span className="gmeta">{x.code} · {x.credits} credits · {x.is_elective ? 'elective' : x.course_type}</span>
                  </div>
                ))}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
