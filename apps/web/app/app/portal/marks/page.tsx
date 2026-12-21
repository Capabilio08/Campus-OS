import { Tiles } from '../../../../components/insights';
import { PortalNotice, ResultTable, chip, type Course } from '../../../../components/portal';
import { portal } from '../../../../lib/portal';

interface Block { semester: number; year_label: string; sgpa: number | null; credits_registered: number; credits_earned: number; result: string; courses: Course[] }
interface Academics { cgpa: number | null; credits_earned: number; credits_registered: number; backlogs: { course_code: string; title: string; semester: number; year_label: string; status: string }[]; semesters: Block[]; ongoing: Block | null }

export default async function PortalMarks() {
  const { res } = await portal<Academics>('academics');
  const a = res?.data;
  return (
    <div className="page">
      <h1>My marks and results</h1>
      {!a ? <PortalNotice message={res?.message ?? null} /> : (
        <>
          <Tiles items={[{ label: 'CGPA', value: a.cgpa ?? '-', hint: `${a.credits_earned} of ${a.credits_registered} credits earned` }, { label: 'Backlogs', value: a.backlogs.length, hint: a.backlogs.length ? 'Courses still to clear' : 'None' }]} />
          {a.backlogs.length > 0 && (
            <section className="panel" style={{ marginTop: '1rem' }}><h2>Backlogs</h2>
              <table className="table"><thead><tr><th>Course</th><th>Semester</th><th>Year</th><th>Result</th></tr></thead>
                <tbody>{a.backlogs.map((b) => <tr key={`${b.course_code}${b.semester}`}><td>{b.course_code} · {b.title}</td><td>{b.semester}</td><td>{b.year_label}</td><td>{chip(b.status)}</td></tr>)}</tbody></table>
            </section>
          )}
          {a.ongoing && (
            <section className="panel" style={{ marginTop: '1rem' }}><h2>Semester {a.ongoing.semester} · {a.ongoing.year_label} <small>· in progress, mid-term marks so far</small></h2>
              <ResultTable courses={a.ongoing.courses} />
            </section>
          )}
          {a.semesters.length === 0 && !a.ongoing && <p className="notice" role="status">No results recorded yet.</p>}
          {[...a.semesters].reverse().map((b) => (
            <section className="panel" key={b.semester} style={{ marginTop: '1rem' }}>
              <h2>Semester {b.semester} · {b.year_label} <small>· SGPA {b.sgpa} · {b.credits_earned} of {b.credits_registered} credits · {chip(b.result)}</small></h2>
              <ResultTable courses={b.courses} />
            </section>
          ))}
        </>
      )}
    </div>
  );
}
