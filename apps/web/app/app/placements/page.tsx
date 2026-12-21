import Link from 'next/link';
import { BarCard, Chip, Stats, hue, isPage, load } from '../../../components/ops';
import { packageOf } from '../../../lib/placements';
import { date } from '../../../lib/format';

interface Drive { id: string; company: string; role: string; ctc_lpa: number | null; package_text: string | null; drive_on: string | null; status: string; applicants: number; offers: number }
interface Data { companies: number; drives: number; upcoming: number; offers: number; placedStudents: number; applicants: number; avgCtc: number | null; highestCtc: number | null; topRecruiters: { company: string; offers: number; ctc: number }[]; next: Drive[] }

export default async function Placements() {
  const r = await load<Data>('Training and placements', '/v1/placements/dashboard');
  if (isPage(r)) return r.page;
  const d = r.data;
  return (
    <div className="page wide-page">
      <div className="page-head"><h1>Training and placements</h1><div className="page-actions"><Link className="btn small" href="/app/placements/drives">All drives</Link></div></div>
      <p className="page-lede">Companies visiting, students applying, and offers made.</p>
      <Stats items={[
        { label: 'Students placed', value: d.placedStudents.toLocaleString('en-IN'), hint: `${d.offers} offers`, hue: '#19b394' }, { label: 'Companies', value: d.companies, hint: `${d.drives} drives`, hue: '#4361ee' },
        { label: 'Average package', value: d.avgCtc === null ? '-' : `₹${d.avgCtc} LPA`, hue: '#8a6cff' }, { label: 'Highest package', value: d.highestCtc === null ? '-' : `₹${d.highestCtc} LPA`, hue: '#f5a524' },
      ]} />
      <div className="panels2"><BarCard title="Offers by company" color="#19b394" rows={d.topRecruiters.map((t) => ({ label: t.company, value: t.offers, note: `up to ₹${t.ctc} LPA` }))} empty="No offers yet." /></div>
      <h2 className="gsection">Coming up <small>{d.upcoming} open drives</small></h2>
      <div className="gcards wide">
        {d.next.map((x) => (
          <Link key={x.id} href={`/app/placements/drives/${x.id}`} className="gcard" style={hue('#4361ee')}>
            <span className="stack"><span className="gcode">{x.drive_on ? date(x.drive_on) : 'Date to be announced'} · {packageOf(x)}</span><span className="gt">{x.company}</span><span className="gmeta">{x.role}</span><span className="chips"><Chip tone={x.status === 'ongoing' ? 'warn' : 'info'}>{x.status}</Chip><Chip>{x.applicants} applied</Chip></span></span>
          </Link>))}
      </div>
    </div>
  );
}
