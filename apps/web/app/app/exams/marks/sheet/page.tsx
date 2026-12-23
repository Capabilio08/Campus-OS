import Link from 'next/link';
import { redirect } from 'next/navigation';
import { MarkGrid } from '../../../../../components/MarkGrid';
import { Chip, Flash, isPage, load } from '../../../../../components/ops';
import { api } from '../../../../../lib/api';
import { getAccess } from '../../../../../lib/access';
import { getCollege } from '../../../../../lib/context';
import { TableSearch } from '../../../../../components/TableSearch';

interface Sheet {
  card: { offeringId: string; course_code: string; title: string; isLab: boolean; section: string; students: number; entered: number; status: string; note: string | null; faculty_name: string };
  canEdit: boolean; locked: boolean; limits: { mid: number; lab: number };
  students: { id: string; admission_no: string; full_name: string; mid1: number | null; mid2: number | null; lab: number | null; internal: number | null }[];
}

async function save(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app/exams');
  const id = String(f.get('offeringId'));
  const r = await api<{ status: string }>('/v1/exams/marks/save', { method: 'POST', collegeId: college.collegeId, body: { offeringId: id, submit: f.get('intent') === 'submit', rows: JSON.parse(String(f.get('payload'))) } });
  redirect(`/app/exams/marks/sheet?offeringId=${id}&${r.ok ? `ok=${r.data?.status === 'submitted' ? 'Submitted to your head of department.' : 'Draft saved.'}` : `error=${encodeURIComponent(r.message ?? 'Could not save')}`}`);
}
async function review(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app/exams');
  const id = String(f.get('offeringId'));
  const r = await api('/v1/exams/marks/review', { method: 'POST', collegeId: college.collegeId, body: { offeringId: id, decision: String(f.get('decision')), note: String(f.get('note') ?? '').trim() || undefined } });
  redirect(r.ok ? '/app/exams/review?ok=Decision recorded.' : `/app/exams/marks/sheet?offeringId=${id}&error=${encodeURIComponent(r.message ?? 'Could not record')}`);
}

export default async function SheetPage({ searchParams }: { searchParams: Promise<{ offeringId?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Sheet>('Mark sheet', `/v1/exams/marks/sheet?offeringId=${f.offeringId ?? ''}`);
  if (isPage(r)) return r.page;
  const d = r.data; const c = d.card;
  const canReview = (await getAccess(r.college)).has('exams.approve') && c.status === 'submitted' && !d.canEdit;
  const banner: Record<string, string> = { submitted: `With the head of department for review. Marks are locked until they decide.`, approved: 'Approved. These marks are locked.', returned: `Sent back${c.note ? `: “${c.note}”` : ''}. Correct them and submit again.` };
  return (
    <div className="page wide-page">
      <p className="page-crumb"><Link href="/app/exams/marks">Enter marks</Link> / {c.course_code}</p>
      <h1>{c.title}</h1>
      <p className="page-lede">{c.section} · {c.isLab ? 'Lab course' : 'Theory course'} · taught by {c.faculty_name}</p>
      <Flash ok={f.ok} error={f.error} />
      {banner[c.status] && <p className="notice" role="status"><Chip tone={c.status === 'approved' ? 'good' : c.status === 'returned' ? 'bad' : 'warn'}>{c.status}</Chip> {banner[c.status]}</p>}
      {canReview && (
        <form action={review} className="gcard gform" style={{ padding: '1rem 1.3rem' }}>
          <input type="hidden" name="offeringId" value={c.offeringId} />
          <h3 className="gt">Your decision</h3>
          <div className="gbody" style={{ padding: 0 }}><div style={{ display: 'flex', flexWrap: 'wrap', gap: '.8rem', alignItems: 'end' }}>
            <label className="grow">If you send it back, say what to correct<input name="note" maxLength={300} placeholder="Check the second test for the last five students" /></label>
            <button className="btn" type="submit" name="decision" value="approve">Approve and lock</button>
            <button className="btn ghost" type="submit" name="decision" value="return">Send back</button></div></div>
        </form>
      )}
      {d.canEdit ? <MarkGrid students={d.students} isLab={c.isLab} limits={d.limits} action={save} fields={{ offeringId: c.offeringId }} /> : (
        <>
        <TableSearch target="marks-table" />
        <div className="table-wrap" id="marks-table"><table className="table"><thead><tr><th>Student</th>{c.isLab ? <th className="num">Lab internal</th> : <><th className="num">Mid-1</th><th className="num">Mid-2</th></>}<th className="num">Internal (/30)</th></tr></thead>
          <tbody>{d.students.map((s) => <tr key={s.id}><td>{s.full_name}<br /><small>{s.admission_no}</small></td>{c.isLab ? <td className="num">{s.lab ?? '-'}</td> : <><td className="num">{s.mid1 ?? '-'}</td><td className="num">{s.mid2 ?? '-'}</td></>}<td className="num"><b>{s.internal ?? '-'}</b></td></tr>)}</tbody></table></div>
        </>
      )}
    </div>
  );
}
