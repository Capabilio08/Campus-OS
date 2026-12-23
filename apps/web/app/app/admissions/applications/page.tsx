import Link from 'next/link';
import { StatusChip } from '../../../../components/StatusChip';
import { api } from '../../../../lib/api';
import { STATUS_TEXT, groupByDegree, programLabel, type ApplicationRow, type Program, type Year } from '../../../../lib/admissions';
import { getCollege } from '../../../../lib/context';

type Search = { status?: string; programId?: string; academicYearId?: string; q?: string };

export default async function Applications({ searchParams }: { searchParams: Promise<Search> }) {
  const f = await searchParams;
  const college = await getCollege();
  if (!college) return <div className="page"><h1>Admissions and enquiries</h1><p className="notice" role="status">No college is linked to your account, or the college service is not reachable.</p></div>;

  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const [apps, programs, years] = await Promise.all([
    api<ApplicationRow[]>(`/v1/admissions/applications${qs ? `?${qs}` : ''}`, { collegeId: college.collegeId }),
    api<Program[]>('/v1/academics/programs', { collegeId: college.collegeId }),
    api<Year[]>('/v1/academics/years', { collegeId: college.collegeId }),
  ]);
  if (apps.status === 403) return <div className="page"><h1>Admissions and enquiries</h1><p className="notice" role="status">Your role cannot view applications. Ask an administrator.</p></div>;
  const needsSetup = programs.ok && years.ok && (programs.data?.length === 0 || years.data?.length === 0);

  return (
    <div className="page wide-page">
      <div className="page-head">
        <h1>Applications</h1>
        <div className="page-actions">
          <Link className="btn small" href="/app/admissions/new">New application</Link>
        </div>
      </div>
      {needsSetup && <p className="notice" role="status">Before taking applications, <Link href="/app/admissions/setup">add an academic year and at least one program</Link>.</p>}

      <form className="filters" method="get">
        <label>Search<input name="q" defaultValue={f.q} placeholder="Name, application number or phone" /></label>
        <label>Status
          <select name="status" defaultValue={f.status ?? ''}>
            <option value="">All</option>
            {Object.entries(STATUS_TEXT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Stream / branch
          <select name="programId" defaultValue={f.programId ?? ''}>
            <option value="">All</option>
            {groupByDegree(programs.data ?? []).map(([degree, list]) => (
              <optgroup key={degree} label={degree}>{list.map((p) => <option key={p.id} value={p.id}>{programLabel(p)}</option>)}</optgroup>
            ))}
          </select>
        </label>
        <label>Year
          <select name="academicYearId" defaultValue={f.academicYearId ?? ''}>
            <option value="">All</option>
            {years.data?.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
          </select>
        </label>
        <button className="btn small" type="submit">Filter</button>
      </form>

      {!apps.ok ? <p className="notice notice-error" role="alert">{apps.message ?? 'Could not load applications.'}</p> : apps.data?.length === 0 ? (
        <p className="notice" role="status">No applications match. Use <strong>New application</strong> to enter the first one.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Number</th><th>Applicant</th><th>Program</th><th>Score</th><th>Rank</th><th>Status</th><th>Phone</th></tr></thead>
            <tbody>
              {apps.data?.map((a) => (
                <tr key={a.id}>
                  <td><Link href={`/app/admissions/${a.id}`}>{a.application_no}</Link></td>
                  <td>{a.applicant_name}</td>
                  <td>{a.program_code} {a.year_label}</td>
                  <td>{a.score ?? '-'}</td>
                  <td>{a.merit_rank ?? '-'}</td>
                  <td><StatusChip status={a.status} /></td>
                  <td>{a.phone ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
