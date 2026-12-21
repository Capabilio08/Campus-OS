import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FacultyCardLink } from '../../../../../components/FacultyCardLink';
import { api } from '../../../../../lib/api';
import { getCollege } from '../../../../../lib/context';
import type { DepartmentCard, FacultyCard } from '../../../../../lib/faculty';

export default async function DepartmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string }> }) {
  const { id } = await params; const { q } = await searchParams;
  const college = await getCollege();
  if (!college) notFound();
  const [depts, faculty] = await Promise.all([
    api<DepartmentCard[]>('/v1/hr/faculty/departments', { collegeId: college.collegeId }),
    api<FacultyCard[]>(`/v1/hr/faculty?departmentId=${encodeURIComponent(id)}${q ? `&q=${encodeURIComponent(q)}` : ''}`, { collegeId: college.collegeId }),
  ]);
  if (faculty.status === 400) notFound();
  if (faculty.status === 403) return <div className="page"><h1>Faculty</h1><p className="notice" role="status">Your role cannot view faculty records.</p></div>;
  const dept = depts.data?.find((x) => x.id === id);
  return (
    <div className="page wide-page">
      <p className="page-crumb"><Link href="/app/hr">Faculty management</Link> / {dept?.code ?? 'Department'}</p>
      <h1>{dept?.name ?? 'Department'}</h1>
      {dept && <p className="page-lede">{dept.total} faculty · {dept.present} in today{dept.on_leave ? ` · ${dept.on_leave} on leave` : ''}{dept.hod ? ` · Head: ${dept.hod}` : ''}</p>}
      <form className="filters" method="get">
        <label>Search<input name="q" defaultValue={q} placeholder="Name or employee number" /></label>
        <button className="btn small" type="submit">Search</button>
        {q && <Link className="link" href={`/app/hr/department/${id}`}>Clear</Link>}
      </form>
      {!faculty.data ? <p className="notice notice-error" role="alert">{faculty.message}</p> : faculty.data.length === 0 ? <p className="notice" role="status">No faculty match.</p> : (
        <ul className="fcards">{faculty.data.map((f) => <li key={f.id}><FacultyCardLink f={f} /></li>)}</ul>
      )}
    </div>
  );
}
