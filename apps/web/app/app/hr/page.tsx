import Link from 'next/link';
import { NoAccess, Tiles, Unavailable } from '../../../components/insights';
import { api } from '../../../lib/api';
import { getCollege } from '../../../lib/context';
import type { DashboardData, DepartmentCard } from '../../../lib/faculty';

export default async function FacultyDashboard() {
  const college = await getCollege();
  if (!college) return <Unavailable title="Faculty management" message="No college is linked to your account." />;
  const [dash, depts] = await Promise.all([
    api<DashboardData>('/v1/hr/faculty/dashboard', { collegeId: college.collegeId }),
    api<DepartmentCard[]>('/v1/hr/faculty/departments', { collegeId: college.collegeId }),
  ]);
  if (dash.status === 403) return <NoAccess title="Faculty management" />;
  if (!dash.data) return <Unavailable title="Faculty management" message={dash.message} />;
  const d = dash.data;
  const today = new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <div className="page wide-page">
      <div className="page-head"><h1>Faculty management</h1><div className="page-actions"><Link className="btn small" href="/app/hr/staff">Staff directory</Link></div></div>
      <p className="page-lede">Attendance for {today}.</p>
      <Tiles items={[
        { label: 'Total faculty', value: d.total },
        { label: 'Present today', value: d.present, hint: d.notMarked ? `${d.notMarked} not marked yet` : undefined },
        { label: 'On leave', value: d.onLeave, hint: d.absent ? `${d.absent} absent without leave` : undefined },
      ]} />

      <h2 className="section-title">Departments</h2>
      {!depts.data || depts.data.length === 0 ? <p className="notice" role="status">No departments with faculty yet.</p> : (
        <ul className="dcards">
          {depts.data.map((x) => (
            <li key={x.id}>
              <Link href={`/app/hr/department/${x.id}`} className="dcard">
                <span className="dcard-code">{x.code}</span>
                <strong>{x.name}</strong>
                <span className="dcard-hod">{x.hod ? `Head: ${x.hod}` : 'No head assigned'}</span>
                <span className="dcard-bar" aria-hidden="true"><span style={{ width: `${x.total ? (x.present / x.total) * 100 : 0}%` }} /></span>
                <span className="dcard-nums"><b>{x.total}</b> faculty · <b>{x.present}</b> in today{x.on_leave ? ` · ${x.on_leave} on leave` : ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
