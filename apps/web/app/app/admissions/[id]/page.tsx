import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { StatusChip } from '../../../../components/StatusChip';
import { api } from '../../../../lib/api';
import { MOVES, type ApplicationRow } from '../../../../lib/admissions';
import { DocumentChecklist } from '../../../../components/DocumentChecklist';
import { getCollege } from '../../../../lib/context';

interface Detail { application: ApplicationRow; history: { from_status: string | null; to_status: string; note: string | null; created_at: string; actor: string | null }[] }

async function move(formData: FormData): Promise<void> {
  'use server';
  const id = String(formData.get('id')); const collegeId = String(formData.get('college'));
  const res = await api(`/v1/admissions/applications/${id}/status`, {
    method: 'POST', collegeId, body: { to: String(formData.get('to')), note: String(formData.get('note') ?? '').trim() || undefined } });
  redirect(`/app/admissions/${id}${res.ok ? '' : `?error=${encodeURIComponent(res.message ?? 'Could not update')}`}`);
}

async function enrolStudent(formData: FormData): Promise<void> {
  'use server';
  const id = String(formData.get('id'));
  const res = await api<{ studentId: string }>(`/v1/admissions/applications/${id}/enrol`, { method: 'POST', collegeId: String(formData.get('college')), body: {} });
  if (res.ok && res.data) redirect(`/app/students/${res.data.studentId}`);
  redirect(`/app/admissions/${id}?error=${encodeURIComponent(res.message ?? 'Could not enrol')}`);
}

export default async function ApplicationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; docError?: string }> }) {
  const { id } = await params; const { error, docError } = await searchParams;
  const college = await getCollege();
  if (!college) redirect('/app/admissions');
  const res = await api<Detail>(`/v1/admissions/applications/${id}`, { collegeId: college.collegeId });
  if (res.status === 404 || res.status === 400) notFound();
  if (!res.data) return <div className="page"><p className="notice notice-error" role="alert">{res.message ?? 'Could not load this application.'}</p></div>;
  const { application: a, history } = res.data;
  const moves = MOVES[a.status] ?? [];

  return (
    <div className="page">
      <p className="page-crumb"><Link href="/app/admissions/applications">Applications</Link> / {a.application_no}</p>
      <h1>{a.applicant_name}</h1>
      <p className="page-lede"><StatusChip status={a.status} /> {a.program_code} · {a.year_label}</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}

      <dl className="facts">
        <div><dt>Application number</dt><dd>{a.application_no}</dd></div>
        <div><dt>Phone</dt><dd>{a.phone ?? '-'}</dd></div>
        <div><dt>Email</dt><dd>{a.email ?? '-'}</dd></div>
        <div><dt>Score</dt><dd>{a.score ?? '-'}</dd></div>
      </dl>

      {a.status === 'accepted' && (
        <form action={enrolStudent} className="action-box">
          <input type="hidden" name="id" value={a.id} /><input type="hidden" name="college" value={college.collegeId} />
          <p>The student accepted the seat. Enrolling creates their student record and admission number.</p>
          <button className="btn" type="submit">Enrol as student</button>
        </form>
      )}

      {moves.length > 0 && (
        <>
          <h2 className="page-h2">Next step</h2>
          <div className="move-list">
            {moves.map((m) => (
              <form key={m.to} action={move} className="move">
                <input type="hidden" name="id" value={a.id} /><input type="hidden" name="college" value={college.collegeId} /><input type="hidden" name="to" value={m.to} />
                {m.needsNote && <input name="note" placeholder="Reason (required)" required maxLength={500} />}
                <button className="btn small ghost" type="submit">{m.label}</button>
              </form>
            ))}
          </div>
        </>
      )}

      {docError && <p className="notice notice-error" role="alert">{docError}</p>}
      <DocumentChecklist entityType="application" entityId={a.id} collegeId={college.collegeId} backTo={`/app/admissions/${a.id}`} />

      <h2 className="page-h2">History</h2>
      <ol className="timeline">
        {history.map((h, i) => (
          <li key={i}>
            <strong>{h.from_status ? `${h.from_status} to ${h.to_status}` : h.to_status}</strong>
            <span>{new Date(h.created_at).toLocaleString('en-IN')}{h.actor ? ` · ${h.actor}` : ''}</span>
            {h.note && <em>{h.note}</em>}
          </li>
        ))}
      </ol>
    </div>
  );
}
