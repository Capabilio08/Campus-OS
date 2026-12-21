import { PortalNotice } from '../../../components/portal';
import { portal } from '../../../lib/portal';
import { dash, date, inr } from '../../../lib/format';

interface Profile { full_name: string; admission_no: string; roll_no: string | null; email: string | null; status: string; dob: string | null; gender: string | null; program_name: string; degree_name: string | null; stream: string | null; duration_years: number; year_label: string; year_of_study: number; current_semester: number; student_phone: string | null; parent_phone: string | null; father_name: string | null; mother_name: string | null }
interface Academics { cgpa: number | null; backlogs: unknown[] }
interface Attendance { overall: number | null; short: boolean }
interface Perf { overall_score: number }
interface Fees { fees: { summary: { outstanding: number; overdue: number } } }

export default async function PortalProfile() {
  const [p, a, att, perf, fees] = await Promise.all([
    portal<Profile>('profile'), portal<Academics>('academics'), portal<Attendance>('attendance'), portal<Perf>('performance'), portal<Fees>('fees'),
  ]);
  const s = p.res?.data;
  if (!s) return <div className="page"><PortalNotice message={p.res?.message ?? 'Your account is not linked to a college yet.'} /></div>;
  return (
    <div className="page">
      <header className="phead">
        <div className="phead-main">
          <h1>{s.full_name}</h1>
          <p className="phead-sub">{s.roll_no ? `Roll ${s.roll_no} · ` : ''}{s.admission_no} · {s.degree_name ?? s.program_name}{s.stream ? ` · ${s.stream}` : ''} · Year {s.year_of_study} of {s.duration_years}, semester {s.current_semester}</p>
        </div>
        <ul className="phead-stats">
          <li><b>{a.res?.data?.cgpa ?? '-'}</b><span>CGPA</span></li>
          <li className={a.res?.data?.backlogs.length ? 'bad' : ''}><b>{a.res?.data ? a.res.data.backlogs.length : '-'}</b><span>Backlogs</span></li>
          <li className={att.res?.data?.short ? 'bad' : ''}><b>{att.res?.data?.overall == null ? '-' : `${att.res.data.overall}%`}</b><span>Attendance</span></li>
          {perf.res?.data && <li><b>{perf.res.data.overall_score}</b><span>Capabilio score</span></li>}
          {fees.res?.data && <li className={fees.res.data.fees.summary.overdue > 0 ? 'bad' : ''}><b>{inr(fees.res.data.fees.summary.outstanding)}</b><span>Fees outstanding</span></li>}
        </ul>
      </header>
      <section className="panel"><h2>My details</h2>
        <dl className="kv">
          <div><dt>Full name</dt><dd>{s.full_name}</dd></div><div><dt>Admission number</dt><dd>{s.admission_no}</dd></div><div><dt>Roll number</dt><dd>{s.roll_no ?? 'Not issued yet'}</dd></div>
          <div><dt>Degree and stream</dt><dd>{s.degree_name ?? '-'} · {s.stream ?? s.program_name}</dd></div><div><dt>Joined</dt><dd>{s.year_label}</dd></div>
          <div><dt>Mobile</dt><dd>{dash(s.student_phone)}</dd></div><div><dt>Email</dt><dd className="kv-long">{dash(s.email)}</dd></div>
          <div><dt>Date of birth</dt><dd>{date(s.dob)}</dd></div><div><dt>Gender</dt><dd>{dash(s.gender)}</dd></div>
          <div><dt>Father’s name</dt><dd>{dash(s.father_name)}</dd></div><div><dt>Mother’s name</dt><dd>{dash(s.mother_name)}</dd></div>
          <div><dt>Parent contact</dt><dd>{dash(s.parent_phone)}</dd></div>
        </dl>
        <p className="page-note">To correct any of these details, ask the college office.</p>
      </section>
    </div>
  );
}
