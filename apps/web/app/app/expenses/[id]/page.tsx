import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { FileText } from 'lucide-react';
import { ExpenseFields } from '../../../../components/ExpenseFields';
import { Flash } from '../../../../components/ops';
import { api, apiUpload } from '../../../../lib/api';
import { getAccess } from '../../../../lib/access';
import { getCollege } from '../../../../lib/context';
import { createClient } from '../../../../lib/supabase/server';
import { CATEGORY_LABEL, EVENT_LABEL, expenseBody, METHOD_LABEL, STATUS_LABEL, type Row } from '../../../../lib/expenses';
import { date, inr } from '../../../../lib/format';

interface Budget { scope: string; budget: number; used: number; after: number; over: boolean }
interface Detail extends Row { vendorId: string | null; firstApprover: string | null; budget: Budget | null; seniorNeeded: 'limit' | 'budget' | null; description: string | null; neededBy: string | null; departmentId: string | null; decisionNote: string | null; decidedBy: string | null; decidedAt: string | null; paidBy: string | null; paymentMethod: string | null; paymentRef: string | null; requesterId: string;
  files: { id: string; type: string; typeLabel: string; name: string; sizeBytes: number; version: number; uploadedBy: string | null; at: string }[]; events: { action: string; note: string | null; actor: string; at: string }[]; canEdit: boolean }
const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

async function work(f: FormData): Promise<void> {
  'use server';
  const id = str(f, 'id'); const college = str(f, 'college'); const intent = str(f, 'intent');
  const go = (q: string) => redirect(`/app/expenses/${id}?${q}`);
  if (intent === 'save') {
    const r = await api(`/v1/expenses/${id}`, { method: 'POST', collegeId: college, body: expenseBody(f) });
    go(r.ok ? 'ok=Saved.' : `error=${encodeURIComponent(r.message ?? 'Could not save')}`);
  }
  const body = { action: intent, note: str(f, 'note') || undefined, approvedAmount: str(f, 'approvedAmount') || undefined, method: str(f, 'method') || undefined, reference: str(f, 'reference') || undefined, paidOn: str(f, 'paidOn') || undefined, paidAmount: str(f, 'paidAmount') || undefined };
  const r = await api(`/v1/expenses/${id}/move`, { method: 'POST', collegeId: college, body });
  go(r.ok ? 'ok=Done.' : `error=${encodeURIComponent(r.message ?? 'Could not do that')}`);
}

async function upload(f: FormData): Promise<void> {
  'use server';
  const id = str(f, 'id'); const file = f.get('file');
  if (!(file instanceof File) || file.size === 0) redirect(`/app/expenses/${id}?error=${encodeURIComponent('Choose a file first')}`);
  const out = new FormData(); out.set('typeCode', str(f, 'typeCode')); out.set('file', file, file.name);
  const r = await apiUpload(`/v1/expenses/${id}/files`, out, str(f, 'college'));
  redirect(`/app/expenses/${id}?${r.ok ? 'ok=File added.' : `error=${encodeURIComponent(r.message ?? 'Upload failed')}`}`);
}

export default async function ExpensePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params; const q = await searchParams; const college = await getCollege(); if (!college) notFound();
  const [res, perms, depts, vendors] = await Promise.all([api<Detail>(`/v1/expenses/${id}`, { collegeId: college.collegeId }), getAccess(college.collegeId), api<{ id: string; name: string }[]>('/v1/expenses/departments', { collegeId: college.collegeId }), api<{ id: string; name: string }[]>('/v1/finance/vendors/options', { collegeId: college.collegeId })]);
  if (res.status === 404) notFound();
  if (!res.data) return <div className="page"><h1>Expense</h1><p className="notice" role="alert">{res.message ?? 'The expense could not be loaded.'}</p></div>;
  const d = res.data; const st = STATUS_LABEL[d.status] ?? { label: d.status, tone: 'idle' };
  const isMine = (await (await createClient()).auth.getUser()).data.user?.id === d.requesterId;
  const canApprove = (perms.has('expenses.approve') && d.status === 'submitted') || (perms.has('expenses.final') && d.status === 'finance_approved'); const canPay = perms.has('expenses.pay') && d.status === 'approved';
  const hid = <><input type="hidden" name="id" value={d.id} /><input type="hidden" name="college" value={college.collegeId} /></>;
  const addable: [string, string][] = [['quotation', 'Quotation'], ['bill', 'Bill or invoice'], ...(perms.has('expenses.pay') ? [['payment_proof', 'Payment proof'] as [string, string]] : [])];
  const open = !['rejected', 'cancelled'].includes(d.status);
  return (
    <div className="page wide-page ex">
      <div className="page-head"><div><p className="rp-auth"><Link href="/app/expenses">Expenses</Link> · {d.expenseNo}</p><h1>{d.title}</h1>
        <p className="page-lede">{CATEGORY_LABEL[d.category] ?? d.category}{d.department ? ` · ${d.department}` : ''}{d.vendor ? ` · ${d.vendor}` : ''}. Raised by {d.requestedBy} on {date(d.createdAt)}.</p></div>
        <div className="page-actions"><span className={`ex-chip ${st.tone}`}>{st.label}</span></div></div>
      <Flash ok={q.ok} error={q.error} />

      <section className="ex-money" aria-label="Amounts">
        <div><p className="rp-k">Estimated</p><p className="rp-big">{inr(d.estimated)}</p></div>
        <div><p className="rp-k">Approved</p><p className="rp-big">{d.approved !== null ? inr(d.approved) : '-'}</p></div>
        <div><p className="rp-k">Paid</p><p className="rp-big">{d.paid !== null ? inr(d.paid) : '-'}</p>{d.paidOn && <p className="rp-s">{date(d.paidOn)} · {METHOD_LABEL[d.paymentMethod ?? ''] ?? d.paymentMethod}{d.paymentRef ? ` · ${d.paymentRef}` : ''}</p>}</div>
        {d.neededBy && <div><p className="rp-k">Needed by</p><p className="rp-big">{date(d.neededBy)}</p></div>}
      </section>
      {d.budget && (
        <p className={`notice ${d.budget.over ? 'notice-error' : ''}`} role="status"><b>Budget ({d.budget.scope}):</b> {inr(d.budget.used)} already committed this year, {inr(d.budget.after)} with this expense, against {inr(d.budget.budget)}. {d.budget.over ? 'This is over budget.' : `${inr(d.budget.budget - d.budget.after)} would be left.`}</p>)}
      {d.status === 'finance_approved' && <p className="notice" role="status"><b>Approved by {d.firstApprover ?? 'Finance'}.</b> {d.seniorNeeded === 'budget' ? 'It is over budget' : 'It is above the approval limit'}, so it waits for the Principal before it can be paid.</p>}
      {d.decisionNote && <p className="notice" role="status"><b>{d.decidedBy ?? 'Finance'}:</b> “{d.decisionNote}”</p>}
      {d.description && <section className="ex-card"><h2>Details</h2><p className="ex-desc">{d.description}</p></section>}

      <section className="ex-card" aria-labelledby="files-h"><h2 id="files-h">Quotations, bills and proof</h2>
        {d.files.length === 0 ? <p className="ex-empty">Nothing attached yet.{d.status === 'draft' && ' A quotation or a bill is needed before it can be sent for approval.'}</p> : (
          <ul className="ex-files">{d.files.map((x) => <li key={x.id}><FileText size={18} aria-hidden="true" /><div><a href={`/app/expenses/file/${x.id}`}>{x.name}</a><span>{x.typeLabel} · v{x.version} · {kb(x.sizeBytes)} · {x.uploadedBy ?? 'Someone'} · {date(x.at)}</span></div></li>)}</ul>)}
        {open && (isMine || perms.has('expenses.approve') || perms.has('expenses.pay')) && (
          <div className="ex-uploads">{addable.map(([code, label]) => (
            <form key={code} action={upload} className="ex-up">{hid}<input type="hidden" name="typeCode" value={code} />
              <label>{label}<input name="file" type="file" accept="application/pdf,image/jpeg,image/png" required /></label><button className="btn small ghost" type="submit">Upload</button></form>))}
            <p className="ex-hint">PDF, JPEG or PNG, up to 5 MB. Uploading again replaces the current copy and keeps the old one on record.</p></div>)}
      </section>

      {d.canEdit && (
        <section className="ex-card" aria-labelledby="edit-h"><h2 id="edit-h">Edit details</h2>
          <form action={work}>{hid}<ExpenseFields departments={depts.data ?? []} vendors={vendors.data ?? []} v={{ title: d.title, category: d.category, departmentId: d.departmentId, vendorId: d.vendorId, vendor: d.vendor, description: d.description, neededBy: d.neededBy, estimated: d.estimated }} />
            <div className="ex-actions"><button className="btn small ghost" name="intent" value="save" type="submit">Save changes</button><button className="btn small" name="intent" value="submit" type="submit">Send for approval</button><button className="btn small ghost" name="intent" value="cancel" type="submit" formNoValidate>Cancel this expense</button></div></form></section>)}
      {isMine && (d.status === 'submitted' || d.status === 'finance_approved') && (
        <form action={work} className="ex-inline">{hid}<button className="btn small ghost" name="intent" value="cancel" type="submit">Withdraw this request</button></form>)}

      {canApprove && (
        <section className="ex-card" aria-labelledby="dec-h"><h2 id="dec-h">Decision</h2>
          <form action={work} className="ex-row">{hid}<label>Approve for (₹)<input name="approvedAmount" type="number" min={1} step="0.01" defaultValue={d.estimated} /></label><label className="grow">Note<input name="note" maxLength={300} placeholder="Needed to reject or send back" /></label>
            <button className="btn small ghost" name="intent" value="return" type="submit">Send back</button><button className="btn small ghost" name="intent" value="reject" type="submit">Reject</button><button className="btn small" name="intent" value="approve" type="submit">Approve</button></form></section>)}
      {canPay && (
        <section className="ex-card" aria-labelledby="pay-h"><h2 id="pay-h">Release payment</h2>
          <form action={work} className="ex-row">{hid}<label>Amount paid (₹)<input name="paidAmount" type="number" min={1} step="0.01" defaultValue={d.approved ?? d.estimated} required /></label>
            <label>How<select name="method" required defaultValue=""><option value="" disabled>Choose</option>{Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Transaction or cheque no.<input name="reference" maxLength={80} /></label><label>Date<input name="paidOn" type="date" /></label>
            <button className="btn small" name="intent" value="pay" type="submit">Mark as paid</button></form></section>)}

      <section className="ex-card" aria-label="History"><h2>History</h2>
        <ol className="rp-hist">{d.events.map((e, i) => <li key={i}><b>{EVENT_LABEL[e.action] ?? e.action}</b> by {e.actor}{e.note ? ` · “${e.note}”` : ''}<span>{new Date(e.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span></li>)}</ol></section>
    </div>
  );
}
