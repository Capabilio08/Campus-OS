import Link from 'next/link';
import { Pager } from '../../../../components/Pager';
import { api } from '../../../../lib/api';
import { getAccess } from '../../../../lib/access';
import { getCollege } from '../../../../lib/context';

interface Row { id: string; user_id: string; employee_no: string; full_name: string; email: string | null; phone: string | null; kind: string; designation: string; department_code: string | null; qualification: string | null; joined_on: string | null; status: string; left_on: string | null; role: string | null }
interface Page { rows: Row[]; total: number; page: number; pageSize: number }

export default async function StaffDirectory({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; status?: string; page?: string }> }) {
  const f = await searchParams;
  const college = await getCollege();
  if (!college) return <div className="page"><h1>Staff directory</h1><p className="notice" role="status">No college is linked to your account.</p></div>;
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const res = await api<Page>(`/v1/hr/staff${qs ? `?${qs}` : ''}`, { collegeId: college.collegeId });
  const canManage = (await getAccess(college.collegeId)).has('platform.members_write');
  if (res.status === 403) return <div className="page"><h1>Staff directory</h1><p className="notice" role="status">Your role cannot view the staff directory.</p></div>;
  return (
    <div className="page wide-page">
      <div className="page-head"><div><h1>Staff directory</h1>
      <p className="page-lede">Teaching and non-teaching staff, including drivers, cleaners and others without an email. Open a name to change their details, role or access.</p></div>
        <div className="page-actions"><Link className="btn small" href="/app/members/manage#add">Add a person</Link></div></div>
      <form className="filters" method="get">
        <label className="ex-q">Search<input name="q" type="search" defaultValue={f.q} placeholder="Name, employee number or designation" /></label>
        <label>Kind<select name="kind" defaultValue={f.kind ?? ''}><option value="">All staff</option><option value="teaching">Teaching</option><option value="non_teaching">Non-teaching</option></select></label>
        <label>Showing<select name="status" defaultValue={f.status ?? ''}><option value="">Current staff</option><option value="former">Former staff</option><option value="all">Everyone</option></select></label>
        <button className="btn small" type="submit">Filter</button>
      </form>
      {!res.data ? <p className="notice notice-error" role="alert">{res.message}</p> : res.data.rows.length === 0 ? <p className="notice" role="status">No staff match.</p> : (
        <>
          <section className="pp-people" aria-label="Staff">{res.data.rows.map((s) => (
            <article key={s.id} className={`pp-person${s.status === 'resigned' ? ' off' : ''}`}>
              <span className="pp-av" aria-hidden="true">{s.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')}</span>
              <div className="pp-pbody"><h3><Link href={`/app/members/${s.user_id}`}>{s.full_name}</Link></h3>
                <p className="pp-pr"><span className="pp-rolechip">{s.kind === 'teaching' ? 'Teaching' : 'Non-teaching'}</span>{s.status !== 'active' && <span className="pp-rolechip bad">{s.status === 'resigned' ? `Left${s.left_on ? ` ${new Date(s.left_on).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}` : ''}` : s.status.replaceAll('_', ' ')}</span>}</p>
                <p className="pp-pd">{s.designation} · {s.department_code ?? 'Administration'}</p>
                {s.qualification && <p className="pp-pe">{s.qualification}</p>}<p className="pp-pe">{s.phone ? `Mobile ${s.phone}` : s.email ?? ''}</p><p className="pp-pn">{s.employee_no}{s.joined_on ? ` · joined ${new Date(s.joined_on).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}` : ''}</p>{canManage && <p className="pp-pn"><Link className="link" href={`/app/members/${s.user_id}`}>Edit details</Link> · <Link className="link" href={`/app/members/${s.user_id}#left-h`}>{s.status === 'resigned' ? 'Bring back' : 'Remove from college'}</Link></p>}</div>
            </article>))}</section>
          <Pager basePath="/app/hr/staff" params={f} page={res.data.page} total={res.data.total} pageSize={res.data.pageSize} noun="staff" />
        </>
      )}
    </div>
  );
}
