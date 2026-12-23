import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { api } from '../../../../../lib/api';
import { getCollege } from '../../../../../lib/context';

interface Detail {
  section: { id: string; program_code: string; year_label: string; semester: number; name: string; students: number };
  students: { id: string; admission_no: string; full_name: string }[];
  eligible: { id: string; admission_no: string; full_name: string }[];
  offerings: { id: string; course_code: string; course_title: string; faculty_name: string; required_periods: number; scheduled_periods: number }[];
}
interface Course { id: string; code: string; title: string }
interface Faculty { id: string; full_name: string; role: string }

async function assign(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('sectionId'));
  const studentIds = f.getAll('studentIds').map(String);
  const r = studentIds.length ? await api(`/v1/academics/sections/${id}/students`, { method: 'POST', collegeId: String(f.get('college')), body: { studentIds } }) : null;
  redirect(`/app/academics/classes/${id}${r && !r.ok ? `?error=${encodeURIComponent(r.message ?? 'Could not add students')}` : ''}`);
}
async function offer(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('sectionId'));
  const r = await api('/v1/academics/offerings', { method: 'POST', collegeId: String(f.get('college')), body: { sectionId: id, courseId: String(f.get('courseId')), facultyId: String(f.get('facultyId')) } });
  redirect(`/app/academics/classes/${id}${r.ok ? '' : `?error=${encodeURIComponent(r.message ?? 'Could not add the course')}`}`);
}

export default async function Section({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params; const { error } = await searchParams;
  const college = await getCollege();
  if (!college) notFound();
  const [res, courses, faculty] = await Promise.all([
    api<Detail>(`/v1/academics/sections/${id}`, { collegeId: college.collegeId }),
    api<Course[]>('/v1/academics/courses', { collegeId: college.collegeId }),
    api<Faculty[]>('/v1/academics/faculty', { collegeId: college.collegeId }),
  ]);
  if (res.status === 404 || res.status === 400) notFound();
  if (!res.data) return <div className="page"><p className="notice notice-error" role="alert">{res.message ?? 'Could not load this section.'}</p></div>;
  const d = res.data; const s = d.section;
  const hidden = <><input type="hidden" name="college" value={college.collegeId} /><input type="hidden" name="sectionId" value={s.id} /></>;
  return (
    <div className="page wide-page">
      <p className="page-crumb"><Link href="/app/academics/classes">Classes</Link> / {s.program_code} {s.name}</p>
      <div className="page-head"><h1>{s.program_code} · semester {s.semester} · Section {s.name}</h1><div className="page-actions"><Link className="btn small" href={`/app/academics/timetable?sectionId=${s.id}`}>Open timetable</Link></div></div>
      <p className="page-lede">{s.year_label} · {s.students} students</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}

      <div className="panels">
        <section className="panel"><h2>Courses and teachers</h2>
          {d.offerings.length === 0 ? <p className="empty">No courses yet.</p> : (
            <table className="table"><thead><tr><th>Course</th><th>Teacher</th><th>Periods</th></tr></thead>
              <tbody>{d.offerings.map((o) => <tr key={o.id}><td>{o.course_code} {o.course_title}</td><td>{o.faculty_name}</td><td>{o.scheduled_periods} of {o.required_periods}</td></tr>)}</tbody></table>
          )}
          <form action={offer} className="auth-form inline-form">{hidden}
            <label>Course<select name="courseId" required defaultValue=""><option value="" disabled>Choose</option>{courses.data?.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select></label>
            <label>Teacher<select name="facultyId" required defaultValue=""><option value="" disabled>Choose</option>{faculty.data?.map((f) => <option key={f.id} value={f.id}>{f.full_name}</option>)}</select></label>
            <button className="btn small" type="submit">Add course</button>
          </form>
          {faculty.ok && faculty.data?.length === 0 && <p className="empty">No teachers yet. Invite people with the Faculty role from People and access.</p>}
        </section>

        <section className="panel"><h2>Students in this section</h2>
          {d.students.length === 0 ? <p className="empty">No students yet.</p> : <ul className="plain">{d.students.map((st) => <li key={st.id}>{st.admission_no} · {st.full_name}</li>)}</ul>}
        </section>

        <section className="panel panel-wide"><h2>Add students</h2>
          {d.eligible.length === 0 ? <p className="empty">Every active {s.program_code} student is already in a section for this semester.</p> : (
            <form action={assign}>{hidden}
              <ul className="pill-opt">{d.eligible.map((st) => <li key={st.id}><label className="check"><input type="checkbox" name="studentIds" value={st.id} /> {st.admission_no} · {st.full_name}</label></li>)}</ul>
              <button className="btn small" type="submit">Add selected students</button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
