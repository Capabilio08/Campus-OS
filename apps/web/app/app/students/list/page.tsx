import Link from 'next/link';
import { Pager } from '../../../../components/Pager';
import { Avatar } from '../../../../components/Avatar';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';
import { getScope } from '../../../../lib/access';

interface Student { id: string; admission_no: string; roll_no: string | null; full_name: string; phone: string | null; status: string; program_code: string; program_name: string; stream: string | null; year_label: string; year_of_study: number }
interface Page { rows: Student[]; total: number; page: number; pageSize: number }
interface Degree { id: string; code: string; name: string; streams: { id: string; code: string; stream: string; students: number }[] }

export default async function Students({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; programId?: string; page?: string }> }) {
  const f = await searchParams;
  const college = await getCollege();
  if (!college) return <div className="page"><h1>All students</h1><p className="notice" role="status">No college is linked to your account, or the college service is not reachable.</p></div>;
  const scoped = (await getScope(college.collegeId)).scoped;
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const [res, degrees] = await Promise.all([
    api<Page>(`/v1/students${qs ? `?${qs}` : ''}`, { collegeId: college.collegeId }),
    api<Degree[]>('/v1/academics/degrees', { collegeId: college.collegeId }),
  ]);
  if (res.status === 403) return <div className="page"><h1>All students</h1><p className="notice" role="status">Your role cannot view student records.</p></div>;
  const selected = degrees.data?.flatMap((d) => d.streams.map((s) => ({ ...s, degree: d.name, degreeId: d.id }))).find((s) => s.id === f.programId);

  return (
    <div className="page wide-page">
      <h1>{selected ? `${selected.degree} ${selected.stream}` : scoped ? 'My students' : 'All students'}</h1>
      {selected
        ? <p className="page-lede">{selected.students.toLocaleString('en-IN')} students · <Link className="link" href={`/app/students?degree=${selected.degreeId}`}>Back to {selected.degree} streams</Link></p>
        : <p className="page-lede">{scoped ? 'The students in the classes you teach. Pick a stream, or search by name, admission number or phone.' : 'Pick a stream to see its students, or search anyone by name, admission number or phone.'}</p>}

      {!selected && degrees.data && degrees.data.length > 0 && (
        <section aria-label="Streams" className="streams">
          {degrees.data.filter((d) => d.streams.length > 0).map((d) => (
            <div key={d.id} className="stream-group">
              <h2>{d.name}</h2>
              <ul>
                {d.streams.map((s) => (
                  <li key={s.id}>
                    <Link href={`/app/students/list?programId=${s.id}`} className={s.id === f.programId ? 'scard active' : 'scard'} aria-current={s.id === f.programId ? 'true' : undefined}>
                      <strong>{s.stream}</strong><span>{s.students.toLocaleString('en-IN')} students</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <form className="filters" method="get">
        {f.programId && <input type="hidden" name="programId" value={f.programId} />}
        <label className="ex-q">Search<input name="q" type="search" defaultValue={f.q} placeholder="Name, admission number, roll number or phone" /></label>
        <label>Show<select name="status" defaultValue={f.status ?? ''}><option value="">Current students</option><option value="graduated">Graduated</option><option value="withdrawn">Withdrawn</option><option value="suspended">Suspended</option><option value="all">Everyone, including former students</option></select></label>
        <button className="btn small" type="submit">Filter</button>
        {(f.programId || f.q || f.status) && <Link className="link" href="/app/students/list">Clear filters</Link>}
      </form>

      {!res.data ? <p className="notice notice-error" role="alert">{res.message}</p> : res.data.rows.length === 0 ? (
        <p className="notice" role="status">No students match. Try a different search, or enrol an accepted application from <Link href="/app/admissions">Admissions</Link>.</p>
      ) : (
        <>
          <section className="pp-people" aria-label="Students">{res.data.rows.map((x) => (
            <Link key={x.id} href={`/app/students/${x.id}`} className="pp-person pp-link">
              <Avatar name={x.full_name} size={48} />
              <div className="pp-pbody"><h3>{x.full_name}</h3>
                <p className="pp-pr"><span className="pp-rolechip">{x.roll_no ?? x.admission_no}</span>{x.status !== 'active' && <span className="pp-rolechip bad">{x.status}</span>}</p>
                <p className="pp-pd">{x.program_name}</p><p className="pp-pe">Year {x.year_of_study}{x.phone ? ` · ${x.phone}` : ''}</p></div>
            </Link>))}</section>
          <Pager basePath="/app/students/list" params={f} page={res.data.page} total={res.data.total} pageSize={res.data.pageSize} noun="students" />
        </>
      )}
    </div>
  );
}
