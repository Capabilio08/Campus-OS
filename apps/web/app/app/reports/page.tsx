import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CalendarClock, CheckCircle2, FileText, ShieldAlert } from 'lucide-react';
import { Flash, isPage, load } from '../../../components/ops';
import { api } from '../../../lib/api';
import { STATUS, daysUntil, niceDate } from '../../../lib/reports';

interface Item { templateCode: string; name: string; authority: string; period: string; dueOn: string; filingId: string | null; status: keyof typeof STATUS | null; verified: boolean }

async function start(f: FormData): Promise<void> {
  'use server';
  const r = await api<{ id: string }>('/v1/reports/filings', { method: 'POST', collegeId: String(f.get('college')), body: { templateCode: String(f.get('code')), period: String(f.get('period')) } });
  redirect(r.ok && r.data ? `/app/reports/${r.data.id}` : `/app/reports?error=${encodeURIComponent(r.message ?? 'Could not start the report')}`);
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Item[]>('University and accreditation reports', '/v1/reports/calendar');
  if (isPage(r)) return r.page;
  const items = [...r.data].sort((x, y) => x.dueOn.localeCompare(y.dueOn));
  const open = items.filter((i) => i.status !== 'submitted');
  const next = open[0];
  return (
    <div className="page wide-page rp">
      <div className="page-head"><div><h1>University and accreditation reports</h1>
        <p className="page-lede">What the college has to file, when it is due, and how far each report has come. Campus OS fills in everything it already knows. People type in the rest.</p></div>
        <div className="page-actions"><Link className="btn small ghost" href="/app/reports/filings">All filings</Link></div></div>
      <Flash ok={f.ok} error={f.error} />
      {next && (() => { const d = daysUntil(next.dueOn); return (
        <section className={`rp-next ${d < 0 ? 'late' : d <= 30 ? 'soon' : ''}`} aria-label="Next deadline">
          <CalendarClock size={26} aria-hidden="true" />
          <div><p className="rp-k">Next deadline</p><p className="rp-big">{next.name}</p><p className="rp-s">{next.authority} · year {next.period} · due {niceDate(next.dueOn)}</p></div>
          <p className="rp-days"><b>{Math.abs(d)}</b><span>{d < 0 ? 'days late' : d === 0 ? 'due today' : 'days left'}</span></p>
        </section>); })()}
      <section className="rp-grid" aria-label="Reports">
        {items.map((i) => { const d = daysUntil(i.dueOn); const st = i.status ? STATUS[i.status] : null;
          return (
            <article key={`${i.templateCode}-${i.period}`} className="rp-card">
              <header><span className="rp-ico"><FileText size={20} aria-hidden="true" /></span><span className={`rp-chip ${st?.tone ?? 'idle'}`}>{st?.label ?? 'Not started'}</span></header>
              <h2>{i.name}</h2><p className="rp-auth">{i.authority}</p>
              <dl><div><dt>Year</dt><dd>{i.period}</dd></div><div><dt>Due</dt><dd>{niceDate(i.dueOn)}</dd></div>
                <div><dt>{i.status === 'submitted' ? 'Filed' : 'Time'}</dt><dd className={d < 0 && i.status !== 'submitted' ? 'bad' : undefined}>{i.status === 'submitted' ? 'Done' : d < 0 ? `${-d} days late` : `${d} days left`}</dd></div></dl>
              <p className={`rp-v ${i.verified ? 'ok' : 'warn'}`}>{i.verified ? <><CheckCircle2 size={14} aria-hidden="true" /> Format copied from the published form</> : <><ShieldAlert size={14} aria-hidden="true" /> Outline. Check it against the latest circular</>}</p>
              {i.filingId ? <Link className="btn small" href={`/app/reports/${i.filingId}`}>Open</Link>
                : <form action={start}><input type="hidden" name="college" value={r.college} /><input type="hidden" name="code" value={i.templateCode} /><input type="hidden" name="period" value={i.period} /><button className="btn small" type="submit">Start this report</button></form>}
            </article>);
        })}
      </section>
    </div>
  );
}
