import Link from 'next/link';
import { api } from '../../../lib/api';
import { getCollege } from '../../../lib/context';

interface Result {
  students: { id: string; admission_no: string; roll_no: string | null; status?: string; full_name: string; program_name: string; year_of_study: number }[];
  staff: { id: string; employee_no: string; full_name: string; designation: string; kind: string; department_code: string | null }[];
}

export default async function SearchResults({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const college = await getCollege();
  const res = college && q.trim().length >= 2 ? await api<Result>(`/v1/search?q=${encodeURIComponent(q.trim())}`, { collegeId: college.collegeId }) : null;
  return (
    <div className="page wide-page" style={{ padding: 'clamp(1.5rem, 3vw, 3rem) var(--gutter)' }}>
      <h1>Search</h1>
      <p className="page-lede">{q.trim().length < 2 ? 'Type at least two characters in the search bar at the top.' : <>Results for <strong>“{q.trim()}”</strong></>}</p>
      {res?.status === 403 && <p className="notice" role="status">Your role cannot search people.</p>}
      {res && !res.ok && res.status !== 403 && <p className="notice notice-error" role="alert">{res.message}</p>}
      {res?.data && res.data.students.length === 0 && res.data.staff.length === 0 && <p className="notice" role="status">No students or staff match.</p>}
      {res?.data && res.data.students.length > 0 && (<>
        <h2 className="page-h2">Students</h2>
        <div className="table-wrap"><table className="table"><thead><tr><th>Admission no.</th><th>Name</th><th>Stream</th><th>Year</th></tr></thead>
          <tbody>{res.data.students.map((s) => <tr key={s.id}><td><Link href={`/app/students/${s.id}`}>{s.admission_no}</Link>{s.roll_no ? ` · ${s.roll_no}` : ''}</td><td>{s.full_name}{s.status && s.status !== 'active' ? ` (${s.status})` : ''}</td><td>{s.program_name}</td><td>{s.year_of_study}</td></tr>)}</tbody></table></div>
      </>)}
      {res?.data && res.data.staff.length > 0 && (<>
        <h2 className="page-h2">Staff</h2>
        <div className="table-wrap"><table className="table"><thead><tr><th>Employee no.</th><th>Name</th><th>Designation</th><th>Department</th></tr></thead>
          <tbody>{res.data.staff.map((s) => <tr key={s.id}><td>{s.employee_no}</td><td>{s.kind === 'teaching' ? <Link href={`/app/hr/faculty/${s.id}`}>{s.full_name}</Link> : s.full_name}</td><td>{s.designation}</td><td>{s.department_code ?? 'Administration'}</td></tr>)}</tbody></table></div>
      </>)}
    </div>
  );
}
