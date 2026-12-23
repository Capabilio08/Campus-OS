import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BarList, NoAccess, Panel, Recent, Tiles, Unavailable, when } from '../../../components/insights';
import { api } from '../../../lib/api';
import { getCollege } from '../../../lib/context';
import { getScope } from '../../../lib/access';
import { DegreeSelect } from '../../../components/DegreeSelect';

interface Degree { id: string; code: string; name: string; streams: { id: string; code: string; stream: string; students: number }[] }

async function graduate(f: FormData): Promise<void> {
  'use server';
  const r = await api<{ graduated: number }>('/v1/lifecycle/graduate', { method: 'POST', collegeId: String(f.get('college')) });
  redirect(`/app/students?${r.ok && r.data ? `ok=${encodeURIComponent(`${r.data.graduated.toLocaleString('en-IN')} students graduated. Their records are kept; search for them by name any time.`)}` : `error=${encodeURIComponent(r.message ?? 'Could not graduate students')}`}`);
}

interface Data {
  total: number; byStatus: Record<string, number>;
  byProgram: { program: string; count: number }[]; byGender: { gender: string; count: number }[];
  recent: { admission_no: string; full_name: string; created_at: string }[];
}

export default async function StudentsDashboard({ searchParams }: { searchParams: Promise<{ degree?: string; ok?: string; error?: string }> }) {
  const { degree, ok, error } = await searchParams;
  const college = await getCollege();
  if (!college) return <Unavailable title="Student records" message="No college is linked to your account." />;
  const scope = await getScope(college.collegeId); const scoped = scope.scoped; const canManage = scope.permissions.has('students.manage');
  const [res, degs, done] = await Promise.all([
    api<Data>('/v1/insights/students', { collegeId: college.collegeId }),
    api<Degree[]>('/v1/academics/degrees', { collegeId: college.collegeId }),
    canManage ? api<{ total: number; byProgram: { program: string; count: number }[] }>('/v1/lifecycle/completed', { collegeId: college.collegeId }) : Promise.resolve(null),
  ]);
  if (res.status === 403) return <NoAccess title="Student records" />;
  if (!res.data) return <Unavailable title="Student records" message={res.message} />;
  const d = res.data;
  const withStreams = (degs.data ?? []).filter((x) => x.streams.length > 0)
    .map((x) => ({ ...x, students: x.streams.reduce((n, s) => n + s.students, 0) }));
  const picked = withStreams.some((x) => x.id === degree) ? degree! : '';
  const shown = withStreams.filter((x) => !picked || x.id === picked);
  return (
    <div className="page wide-page">
      <div className="page-head">
        <h1>{scoped ? 'My students' : 'Student records'}</h1>
        <div className="page-actions"><Link className="btn small ghost" href="/app/students/list">See all students</Link></div>
      </div>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {ok && <p className="notice" role="status">{ok}</p>}
      {canManage && done?.data && done.data.total > 0 && (
        <section className="notice" role="status" aria-label="Students who have finished their course">
          <strong>{done.data.total.toLocaleString('en-IN')} students have completed their course</strong> ({done.data.byProgram.map((x) => `${x.program} ${x.count}`).join(', ')}).
          They are still counted as current students until you graduate them. Graduating keeps their records and frees their hostel bed and bus seat.
          <form action={graduate} style={{ display: 'inline', marginLeft: '.75rem' }}><input type="hidden" name="college" value={college.collegeId} /><button className="btn small" type="submit">Graduate them</button></form>
        </section>
      )}
      {!picked && <Tiles items={[
        { label: 'Students in the college', value: d.total, hint: 'studying now' },
        { label: 'Graduated', value: d.byStatus.graduated ?? 0, hint: 'kept on record' },
        { label: 'Withdrawn', value: d.byStatus.withdrawn ?? 0 },
        { label: 'Suspended', value: d.byStatus.suspended ?? 0 },
      ]} />}
      {withStreams.length > 0 && (
        <section aria-label="Streams">
          <div className="page-head">
            <h2 className="section-title">Streams</h2>
            <DegreeSelect options={withStreams} value={picked} />
          </div>
          {shown.map((x) => (
            <div key={x.id} className="stream-group">
              <h3 className="stream-group-title">{x.name} <span>· {x.students.toLocaleString('en-IN')} students</span></h3>
              <ul className="dcards">
                {x.streams.map((s) => (
                  <li key={s.id}>
                    <Link href={`/app/students/list?programId=${s.id}`} className="dcard">
                      <span className="dcard-code">{s.code}</span>
                      <strong>{s.stream}</strong>
                      <span className="dcard-nums"><b>{s.students.toLocaleString('en-IN')}</b> students</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
      {!picked && <div className="panels">
        <Panel title="By program"><BarList rows={d.byProgram.map((p) => ({ label: p.program, value: p.count }))} empty="No students yet. Enrol an accepted application from Admissions." /></Panel>
        <Panel title="By gender"><BarList rows={d.byGender.map((p) => ({ label: p.gender, value: p.count }))} /></Panel>
        <Panel title="Recently enrolled"><Recent items={d.recent.map((s) => ({ primary: s.full_name, secondary: `${s.admission_no} · ${when(s.created_at)}` }))} /></Panel>
      </div>}
    </div>
  );
}
