import Link from 'next/link';
import { BarCard, Stats, hue, isPage, load } from '../../../components/ops';
import { date } from '../../../lib/format';

interface Data {
  titles: number; copies: number; out: number; overdue: number; fineOutstanding: number; byCategory: { category: string; titles: number }[];
  overdueList: { id: string; title: string; full_name: string; admission_no: string; due_on: string; days_late: number }[];
}

export default async function Library() {
  const r = await load<Data>('Library', '/v1/library/dashboard');
  if (isPage(r)) return r.page;
  const d = r.data;
  return (
    <div className="page wide-page">
      <div className="page-head"><h1>Library</h1><div className="page-actions"><Link className="btn small" href="/app/library/issues">Issue or return</Link><Link className="btn small ghost" href="/app/library/catalogue">Catalogue</Link></div></div>
      <p className="page-lede">Books on the shelf, books out, and what is late. Loans run 14 days; a late book costs ₹2 a day.</p>
      <Stats items={[
        { label: 'Titles', value: d.titles.toLocaleString('en-IN'), hint: `${d.copies.toLocaleString('en-IN')} copies`, hue: '#4361ee' }, { label: 'Out now', value: d.out.toLocaleString('en-IN'), hue: '#19b394' },
        { label: 'Overdue', value: d.overdue.toLocaleString('en-IN'), hue: d.overdue ? '#d93a00' : '#19b394' }, { label: 'Fines charged', value: `₹${Math.round(d.fineOutstanding).toLocaleString('en-IN')}`, hue: '#f5a524' },
      ]} />
      <div className="panels2">
        <BarCard title="Titles by subject" color="#4361ee" rows={d.byCategory.map((c) => ({ label: c.category, value: c.titles }))} />
        <section className="gcard" style={hue('#d93a00')} aria-label="Overdue books"><div className="stack"><h3 className="gt">Most overdue</h3>
          {d.overdueList.length === 0 ? <p className="gmeta">Nothing is overdue.</p> : d.overdueList.map((i) => (
            <div key={i.id} className="mini"><b>{i.title}</b><span /><span className="gmeta">{i.full_name} · {i.admission_no} · due {date(i.due_on)} · {i.days_late} days late</span></div>
          ))}</div></section>
      </div>
    </div>
  );
}
