import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Lock, Printer, Sparkles } from 'lucide-react';
import { Flash } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getAccess } from '../../../../lib/access';
import { getCollege } from '../../../../lib/context';
import { STATUS, daysUntil, niceDate } from '../../../../lib/reports';
import { ReportValue, type Auto, type Field } from '../../../../components/ReportValue';

interface Section { id: string; title: string; fields: Field[] }
interface Detail {
  id: string; name: string; authority: string; period: string; status: keyof typeof STATUS; dueOn: string | null; submittedOn: string | null; referenceNo: string | null; frozen: boolean;
  template: { summary: string; verified: boolean; sourceNote: string; due: { note: string }; sections: Section[] };
  auto: Record<string, Auto>; entries: Record<string, unknown>; progress: { filled: number; total: number };
  events: { action: string; note: string | null; actor: string; at: string }[];
}
const EVENT_TEXT: Record<string, string> = { created: 'Started', saved: 'Saved', sent_for_review: 'Sent for review', approved: 'Approved', returned: 'Returned for changes', submitted: 'Marked as filed', reopened: 'Reopened' };

async function collect(id: string, college: string, f: FormData): Promise<Record<string, unknown>> {
  const d = await api<Detail>(`/v1/reports/filings/${id}`, { collegeId: college });
  const values: Record<string, unknown> = {};
  for (const fld of d.data?.template.sections.flatMap((s) => s.fields) ?? []) {
    if (fld.kind === 'auto') continue;
    if (fld.kind !== 'table') { values[fld.key] = String(f.get(`v:${fld.key}`) ?? ''); continue; }
    const n = Number(f.get(`rows:${fld.key}`) ?? 0);
    values[fld.key] = Array.from({ length: n }, (_, i) => Object.fromEntries(fld.columns!.map((c) => [c.key, String(f.get(`t:${fld.key}:${i}:${c.key}`) ?? '')])));
  }
  return values;
}

async function work(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('id')); const college = String(f.get('college')); const intent = String(f.get('intent'));
  const back = (q: string) => redirect(`/app/reports/${id}?${q}`);
  if (intent === 'save' || intent === 'send') {
    const s = await api(`/v1/reports/filings/${id}/entries`, { method: 'POST', collegeId: college, body: { values: await collect(id, college, f) } });
    if (!s.ok) back(`error=${encodeURIComponent(s.message ?? 'Could not save')}`);
    if (intent === 'save') back('ok=Saved.');
  }
  const body = { action: intent === 'send' ? 'send' : intent, note: String(f.get('note') ?? '') || undefined, referenceNo: String(f.get('referenceNo') ?? '') || undefined, submittedOn: String(f.get('submittedOn') ?? '') || undefined };
  const m = await api(`/v1/reports/filings/${id}/move`, { method: 'POST', collegeId: college, body });
  back(m.ok ? 'ok=Done.' : `error=${encodeURIComponent(m.message ?? 'Could not do that')}`);
}

export default async function ReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params; const q = await searchParams;
  const college = await getCollege(); if (!college) notFound();
  const [res, perms] = await Promise.all([api<Detail>(`/v1/reports/filings/${id}`, { collegeId: college.collegeId }), getAccess(college.collegeId)]);
  if (res.status === 404) notFound();
  if (!res.data) return <div className="page"><h1>Report</h1><p className="notice" role="alert">{res.message ?? 'The report could not be loaded.'}</p></div>;
  const d = res.data; const st = STATUS[d.status]; const editable = d.status === 'draft' && perms.has('reports.manage'); const approver = perms.has('reports.approve');
  const pct = d.progress.total ? Math.round((d.progress.filled / d.progress.total) * 100) : 100; const left = d.dueOn ? daysUntil(d.dueOn) : null;
  const hid = <><input type="hidden" name="id" value={d.id} /><input type="hidden" name="college" value={college.collegeId} /></>;
  return (
    <div className="page wide-page rp">
      <div className="page-head"><div><p className="rp-auth"><Link href="/app/reports">Reports</Link> · {d.authority}</p><h1>{d.name}</h1><p className="page-lede">Year {d.period}. {d.template.summary}</p></div>
        <div className="page-actions"><span className={`rp-chip ${st.tone}`}>{st.label}</span><Link className="btn small ghost" href={`/app/reports/${d.id}/print`}><Printer size={16} aria-hidden="true" /> Print view</Link></div></div>
      <Flash ok={q.ok} error={q.error} />
      <section className="rp-meter" aria-label="Progress">
        <div><p className="rp-k">Typed-in fields</p><p className="rp-big">{d.progress.filled} of {d.progress.total}</p></div>
        <div className="rp-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Fields answered"><i style={{ width: `${pct}%` }} /></div>
        <div><p className="rp-k">Due</p><p className="rp-big">{d.dueOn ? niceDate(d.dueOn) : 'Not set'}</p>{left !== null && d.status !== 'submitted' && <p className={left < 0 ? 'rp-s bad' : 'rp-s'}>{left < 0 ? `${-left} days late` : `${left} days left`}</p>}</div>
        {d.referenceNo && <div><p className="rp-k">Reference</p><p className="rp-big">{d.referenceNo}</p></div>}
      </section>
      {!d.template.verified && <p className="notice" role="status"><b>Check this format.</b> {d.template.sourceNote}</p>}
      {d.frozen && <p className="notice" role="status"><Lock size={14} aria-hidden="true" /> This report was filed. The figures below are the ones that were sent, even if records have changed since.</p>}

      <form action={work} className="rp-form">{hid}
        {d.template.sections.map((s) => (
          <section key={s.id} className="rp-sec" id={s.id} aria-labelledby={`h-${s.id}`}>
            <h2 id={`h-${s.id}`}>{s.title}</h2>
            <div className="rp-fields">{s.fields.map((fld) => <ReportValue key={fld.key} field={fld} auto={fld.auto ? d.auto[fld.auto] : undefined} value={d.entries[fld.key]} editable={editable} />)}</div>
          </section>
        ))}
        {editable && <div className="rp-bar"><span><Sparkles size={15} aria-hidden="true" /> Fields marked “from Campus OS” update by themselves until the report is filed.</span>
          <button className="btn small ghost" name="intent" value="save" type="submit">Save draft</button><button className="btn small" name="intent" value="send" type="submit">Save and send for review</button></div>}
      </form>

      {approver && d.status !== 'draft' && (
        <section className="rp-sec rp-decide" aria-label="Decision">
          <h2>Decision</h2>
          {d.status === 'in_review' && <form action={work} className="rp-row">{hid}<input name="note" placeholder="Note (needed to send it back)" maxLength={300} /><button className="btn small ghost" name="intent" value="return" type="submit">Return for changes</button><button className="btn small" name="intent" value="approve" type="submit">Approve</button></form>}
          {d.status === 'approved' && <form action={work} className="rp-row">{hid}<input name="referenceNo" placeholder="Acknowledgement or reference number" maxLength={80} /><input name="submittedOn" type="date" aria-label="Date filed" /><button className="btn small ghost" name="intent" value="return" type="submit" formNoValidate>Return</button><button className="btn small" name="intent" value="submit" type="submit">Mark as filed</button></form>}
          {d.status === 'submitted' && <form action={work} className="rp-row">{hid}<input name="note" placeholder="Why reopen it?" maxLength={300} /><button className="btn small ghost" name="intent" value="reopen" type="submit">Reopen</button></form>}
        </section>
      )}
      <section className="rp-sec" aria-label="History"><h2>History</h2>
        <ol className="rp-hist">{d.events.map((e, i) => <li key={i}><b>{EVENT_TEXT[e.action] ?? e.action}</b> by {e.actor}{e.note ? ` · “${e.note}”` : ''}<span>{new Date(e.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span></li>)}</ol></section>
    </div>
  );
}
