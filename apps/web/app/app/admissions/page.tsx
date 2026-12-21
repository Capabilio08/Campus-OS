import Link from 'next/link';
import { BarList, NoAccess, Panel, Recent, Tiles, Unavailable, when } from '../../../components/insights';
import { api } from '../../../lib/api';
import { STATUS_TEXT } from '../../../lib/admissions';
import { getCollege } from '../../../lib/context';

interface Data {
  byStatus: Record<string, number>;
  byProgram: { program: string; year: string; total: number; verified: number; offered: number; enrolled: number }[];
  seats: { program: string; year: string; seats: number; taken: number }[];
  recent: { application_no: string; applicant_name: string; to_status: string; created_at: string }[];
}

export default async function AdmissionsDashboard() {
  const college = await getCollege();
  if (!college) return <Unavailable title="Admissions and enquiries" message="No college is linked to your account." />;
  const res = await api<Data>('/v1/insights/admissions', { collegeId: college.collegeId });
  if (res.status === 403) return <NoAccess title="Admissions and enquiries" />;
  if (!res.data) return <Unavailable title="Admissions and enquiries" message={res.message} />;
  const d = res.data; const c = d.byStatus;
  const total = Object.values(c).reduce((a, b) => a + b, 0);
  const funnel = ['submitted', 'verified', 'offered', 'accepted', 'enrolled', 'waitlisted', 'rejected', 'declined', 'withdrawn'];
  const seatsByProgram = [...d.seats.reduce((m, s) => m.set(`${s.program}|${s.year}`, { program: s.program, year: s.year, seats: (m.get(`${s.program}|${s.year}`)?.seats ?? 0) + s.seats, taken: (m.get(`${s.program}|${s.year}`)?.taken ?? 0) + s.taken }), new Map<string, { program: string; year: string; seats: number; taken: number }>()).values()];
  const seatTotals = d.seats.reduce((a, s) => ({ seats: a.seats + s.seats, taken: a.taken + s.taken }), { seats: 0, taken: 0 });

  return (
    <div className="page wide-page">
      <div className="page-head">
        <h1>Admissions and enquiries</h1>
        <div className="page-actions"><Link className="btn small" href="/app/admissions/new">New application</Link></div>
      </div>
      <Tiles items={[
        { label: 'Applications', value: total },
        { label: 'Awaiting verification', value: c.submitted ?? 0, hint: 'Need a documents check' },
        { label: 'Offers out', value: (c.offered ?? 0) + (c.accepted ?? 0), hint: 'Offered or accepted, not yet enrolled' },
        { label: 'Enrolled', value: c.enrolled ?? 0 },
        { label: 'Seats filled', value: `${seatTotals.taken} of ${seatTotals.seats}` },
      ]} />
      <div className="panels">
        <Panel title="Where applications stand">
          <BarList rows={funnel.filter((s) => c[s]).map((s) => ({ label: STATUS_TEXT[s] ?? s, value: c[s] ?? 0 }))} empty="No applications yet. Add the first from New application." />
        </Panel>
        <Panel title="Seats filled">
          <BarList rows={seatsByProgram.map((s) => ({ label: `${s.program} ${s.year}`, value: s.taken, note: `of ${s.seats}` }))}
            max={Math.max(1, ...seatsByProgram.map((s) => s.seats))} empty="No seats set yet. Set them in Programs and seats." />
        </Panel>
        <Panel title="By program" wide>
          {d.byProgram.length === 0 ? <p className="empty">Nothing yet.</p> : (
            <table className="table"><thead><tr><th>Program</th><th>Applied</th><th>Verified</th><th>Offered</th><th>Enrolled</th></tr></thead>
              <tbody>{d.byProgram.map((p) => <tr key={`${p.program}${p.year}`}><td>{p.program} {p.year}</td><td>{p.total}</td><td>{p.verified}</td><td>{p.offered}</td><td>{p.enrolled}</td></tr>)}</tbody></table>
          )}
        </Panel>
        <Panel title="Recent activity">
          <Recent items={d.recent.map((r) => ({ primary: `${r.applicant_name} · ${STATUS_TEXT[r.to_status] ?? r.to_status}`, secondary: `${r.application_no} · ${when(r.created_at)}` }))} />
        </Panel>
      </div>
    </div>
  );
}
