import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api, apiUpload } from '../lib/api';

interface Item {
  type: { code: string; label: string; required: boolean };
  document: { id: string; version: number; original_name: string; size_bytes: number; status: string; review_note: string | null; reviewer: string | null } | null;
}

const STATUS = { pending: 'Waiting for review', verified: 'Verified', rejected: 'Rejected' } as const;
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export async function DocumentChecklist({ entityType, entityId, collegeId, backTo }: { entityType: 'application' | 'student'; entityId: string; collegeId: string; backTo: string }) {
  const res = await api<Item[]>(`/v1/documents/checklist?entityType=${entityType}&entityId=${entityId}`, { collegeId });
  if (res.status === 403) return <p className="notice" role="status">Your role cannot view documents.</p>;
  if (!res.data) return <p className="notice notice-error" role="alert">{res.message ?? 'Could not load documents.'}</p>;

  async function upload(formData: FormData): Promise<void> {
    'use server';
    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) redirect(`${backTo}?docError=${encodeURIComponent('Choose a file first')}`);
    const out = new FormData();
    out.set('entityType', entityType); out.set('entityId', entityId); out.set('typeCode', String(formData.get('typeCode')));
    out.set('file', file, file.name);
    const r = await apiUpload('/v1/documents/upload', out, collegeId);
    redirect(`${backTo}${r.ok ? '' : `?docError=${encodeURIComponent(r.message ?? 'Upload failed')}`}`);
  }

  async function review(formData: FormData): Promise<void> {
    'use server';
    const r = await api(`/v1/documents/${String(formData.get('id'))}/review`, { method: 'POST', collegeId,
      body: { decision: String(formData.get('decision')), note: String(formData.get('note') ?? '').trim() || undefined } });
    redirect(`${backTo}${r.ok ? '' : `?docError=${encodeURIComponent(r.message ?? 'Could not save')}`}`);
  }

  const missing = res.data.filter((i) => i.type.required && i.document?.status !== 'verified').length;
  return (
    <section className="docs" aria-labelledby="docs-h">
      <h2 id="docs-h" className="page-h2">Documents</h2>
      <p className="page-note">{missing === 0 ? 'All required documents are verified.' : `${missing} required ${missing === 1 ? 'document is' : 'documents are'} not verified yet. The application cannot be marked verified until they are.`} PDF, JPEG or PNG, up to 5 MB.</p>
      <ul className="doclist">
        {res.data.map((i) => (
          <li key={i.type.code} className="docrow">
            <div className="docrow-main">
              <strong>{i.type.label}</strong>{i.type.required && <small className="req"> Required</small>}
              {i.document ? (
                <span className="docfile">
                  <Link href={`/app/documents/${i.document.id}/download`} prefetch={false}>{i.document.original_name}</Link>
                  <small> v{i.document.version} · {kb(i.document.size_bytes)}</small>
                  <em className={`dstat dstat-${i.document.status}`}>{STATUS[i.document.status as keyof typeof STATUS] ?? i.document.status}</em>
                  {i.document.review_note && <small className="docnote">“{i.document.review_note}”{i.document.reviewer ? ` · ${i.document.reviewer}` : ''}</small>}
                </span>
              ) : <span className="docfile docmissing">Not uploaded</span>}
            </div>
            <div className="docrow-actions">
              {i.document?.status === 'pending' && (
                <>
                  <form action={review}><input type="hidden" name="id" value={i.document.id} /><input type="hidden" name="decision" value="verified" /><button className="btn small" type="submit">Verify</button></form>
                  <form action={review} className="reject"><input type="hidden" name="id" value={i.document.id} /><input type="hidden" name="decision" value="rejected" /><input name="note" placeholder="Reason" required maxLength={500} aria-label={`Reason for rejecting ${i.type.label}`} /><button className="btn small ghost" type="submit">Reject</button></form>
                </>
              )}
              <form action={upload} className="upload">
                <input type="hidden" name="typeCode" value={i.type.code} />
                <input name="file" type="file" accept="application/pdf,image/jpeg,image/png" required aria-label={`Choose file for ${i.type.label}`} />
                <button className="btn small ghost" type="submit">{i.document ? 'Upload new version' : 'Upload'}</button>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
