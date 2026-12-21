import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Chip, Flash, hue, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';
import { date, inr } from '../../../../lib/format';

interface Hit { rows: { id: string; admission_no: string; full_name: string; program_name: string }[] }
interface Profile { id: string; admission_no: string; full_name: string; program_name: string }
interface Fees { summary: { outstanding: number }; items: { id: string; academic_year: string; fee_type: string; description: string; amount_due: number; amount_paid: number; outstanding: number; due_on: string; receipt_no: string | null; status: string; overdue: boolean }[] }

async function pay(f: FormData): Promise<void> {
  'use server';
  const sid = String(f.get('studentId'));
  const r = await api<{ receiptNo: string }>(`/v1/fees/collect/${sid}`, { method: 'POST', collegeId: String(f.get('college')), body: {
    ledgerId: String(f.get('ledgerId')), amount: Number(f.get('amount')), method: String(f.get('method')), reference: String(f.get('reference') ?? '').trim() || undefined } });
  redirect(`/app/fees/collect?studentId=${sid}${r.ok ? `&ok=${encodeURIComponent(`Receipt ${r.data?.receiptNo} issued.`)}` : `&error=${encodeURIComponent(r.message ?? 'Could not record the payment')}`}`);
}

export default async function Collect({ searchParams }: { searchParams: Promise<{ q?: string; studentId?: string; ok?: string; error?: string }> }) {
  const f = await searchParams;
  const college = await getCollege();
  if (!college) redirect('/app/fees');
  const c = college.collegeId;
  const [hits, student, fees] = await Promise.all([
    f.q ? api<Hit>(`/v1/students?q=${encodeURIComponent(f.q)}`, { collegeId: c }) : Promise.resolve(null),
    f.studentId ? api<Profile>(`/v1/students/${f.studentId}`, { collegeId: c }) : Promise.resolve(null),
    f.studentId ? api<Fees>(`/v1/students/${f.studentId}/fees`, { collegeId: c }) : Promise.resolve(null),
  ]);
  const sd = student?.data;
  const open = fees?.data?.items.filter((i) => i.outstanding > 0) ?? [];
  return (
    <div className="page wide-page">
      <h1>Collect fees</h1>
      <p className="page-lede">Find the student, choose the fee, record what they paid. A receipt number is issued and the payment goes to reconciliation.</p>
      <Flash ok={f.ok} error={f.error} />
      <form method="get" className="filters"><label>Find a student<input name="q" type="search" defaultValue={f.q} placeholder="Type a name, admission number (24BAIML0009) or phone number" autoFocus /></label><button className="btn small" type="submit">Find</button></form>
      {hits?.data && (hits.data.rows.length === 0 ? <p className="notice" role="status">No student matches.</p> : (
        <div className="gcards">{hits.data.rows.slice(0, 12).map((s) => (
          <Link key={s.id} href={`/app/fees/collect?studentId=${s.id}`} className="gcard"><span className="stack"><span className="gcode">{s.admission_no}</span><span className="gt">{s.full_name}</span><span className="gmeta">{s.program_name}</span></span></Link>
        ))}</div>
      ))}
      {sd && fees?.data && (
        <>
          <h2 className="gsection">{sd.full_name} <small>{sd.admission_no} · {sd.program_name} · {inr(fees.data.summary.outstanding)} outstanding</small></h2>
          {open.length === 0 ? <p className="notice" role="status">Nothing is due. All fees are paid.</p> : (
            <div className="gcards wide">{open.map((i) => (
              <div key={i.id} className="gcard" style={hue(i.overdue ? '#d93a00' : '#f5a524')}>
                <div className="stack">
                  <span className="gcode">{i.academic_year} · {i.fee_type}</span><span className="gt">{i.description}</span>
                  <span className="chips">{i.overdue ? <Chip tone="bad">overdue since {date(i.due_on)}</Chip> : <Chip tone="warn">due {date(i.due_on)}</Chip>}<Chip>{inr(i.outstanding)} to pay</Chip></span>
                  <form action={pay} className="gform" style={{ margin: '.6rem 0 0' }}>
                    <div className="gbody" style={{ padding: 0 }}>
                      <input type="hidden" name="college" value={c} /><input type="hidden" name="studentId" value={sd.id} /><input type="hidden" name="ledgerId" value={i.id} />
                      <label>Amount<input name="amount" type="number" min="1" max={i.outstanding} step="0.01" defaultValue={i.outstanding} required /></label>
                      <label>Method<select name="method" defaultValue="upi"><option value="upi">UPI</option><option value="card">Card</option><option value="netbanking">Net banking</option><option value="cash">Cash</option><option value="cheque">Cheque</option></select></label>
                      <label>Reference<input name="reference" placeholder="Optional" maxLength={60} /></label>
                      <button className="btn small" type="submit">Record payment</button>
                    </div>
                  </form>
                </div>
              </div>
            ))}</div>
          )}
        </>
      )}
    </div>
  );
}
