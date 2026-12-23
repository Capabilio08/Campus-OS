import { redirect } from 'next/navigation';
import { Flash, hue, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';
import { date } from '../../../../lib/format';

interface Row { id: string; program_code: string; course_code: string; title: string; semester: number; exam_on: string; session: string; room: string | null }
interface Program { id: string; code: string; name: string }
interface Course { id: string; code: string; title: string }

async function add(f: FormData): Promise<void> {
  'use server';
  const r = await api('/v1/exams/schedule', { method: 'POST', collegeId: String(f.get('college')), body: {
    programId: String(f.get('programId')), courseId: String(f.get('courseId')), semester: Number(f.get('semester')), examOn: String(f.get('examOn')), session: String(f.get('session')), room: String(f.get('room') ?? '').trim() || undefined } });
  redirect(`/app/exams/schedule?${r.ok ? 'ok=Exam added.' : `error=${encodeURIComponent(r.message ?? 'Could not add the exam')}`}`);
}
async function remove(f: FormData): Promise<void> {
  'use server';
  await api(`/v1/exams/schedule/${String(f.get('id'))}`, { method: 'DELETE', collegeId: String(f.get('college')) });
  redirect('/app/exams/schedule?ok=Exam removed.');
}

export default async function Schedule({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Row[]>('Exam schedule', '/v1/exams/schedule');
  if (isPage(r)) return r.page;
  const [programs, courses] = await Promise.all([api<Program[]>('/v1/academics/programs', { collegeId: r.college }), api<Course[]>('/v1/academics/courses', { collegeId: r.college })]);
  const days = [...new Set(r.data.map((x) => x.exam_on))];
  return (
    <div className="page wide-page">
      <h1>Exam schedule</h1>
      <p className="page-lede">Upcoming exams by day. FN is the forenoon session and AN the afternoon.</p>
      <Flash ok={f.ok} error={f.error} />
      <details className="gcard gform"><summary>Add an exam</summary>
        <div className="gbody"><form action={add}><input type="hidden" name="college" value={r.college} />
          <label>Program<select name="programId" required defaultValue=""><option value="" disabled>Choose</option>{programs.data?.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></label>
          <label className="grow">Course<select name="courseId" required defaultValue=""><option value="" disabled>Choose</option>{courses.data?.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select></label>
          <label>Semester<input name="semester" type="number" min={1} max={12} defaultValue={1} required /></label>
          <label>Date<input name="examOn" type="date" required /></label>
          <label>Session<select name="session" defaultValue="FN"><option value="FN">FN</option><option value="AN">AN</option></select></label>
          <label>Hall<input name="room" maxLength={40} placeholder="Hall 3" /></label>
          <button className="btn small" type="submit">Add exam</button></form></div></details>
      {days.length === 0 ? <p className="notice" role="status">No upcoming exams. Add one above.</p> : days.map((d) => (
        <section key={d}><h2 className="gsection">{date(d)} <small>{new Date(d).toLocaleDateString('en-IN', { weekday: 'long' })}</small></h2>
          <div className="gcards wide">{r.data.filter((x) => x.exam_on === d).map((x) => (
            <div key={x.id} className="gcard" style={hue(x.session === 'FN' ? '#4361ee' : '#f5a524')}>
              <span className="stack"><span className="gcode">{x.program_code} · sem {x.semester} · {x.session}{x.room ? ` · ${x.room}` : ''}</span><span className="gt">{x.title}</span><span className="gmeta">{x.course_code}</span>
                <form action={remove}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="id" value={x.id} /><button className="btn small ghost" type="submit">Remove</button></form></span>
            </div>))}</div></section>
      ))}
    </div>
  );
}
