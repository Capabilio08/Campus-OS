import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Pager } from '../../../../components/Pager';
import { Chip, Flash, Stats, hue, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getAccess } from '../../../../lib/access';
import { getCollege } from '../../../../lib/context';
import { date } from '../../../../lib/format';
import { TableSearch } from '../../../../components/TableSearch';

interface Row { id: string; kind: 'leave' | 'on_duty'; from_date: string; to_date: string; reason: string; status: 'pending' | 'approved' | 'rejected'; decision_note: string | null; student_id: string; full_name: string; admission_no: string; program_name: string; requested_by: string; decided_by: string | null; days: number }
interface Page { rows: Row[]; total: number; page: number; pageSize: number }
interface Over { pending: number; approvedNow: number; onDutyNow: number; month: number }
const TABS = [['pending', 'Waiting for a decision'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['', 'All']] as const;

async function request(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app/attendance');
  const v = (k: string) => String(f.get(k) ?? '').trim();
  const r = await api('/v1/attendance/leave', { method: 'POST', collegeId: college.collegeId, body: { admissionNo: v('admissionNo'), kind: v('kind'), fromDate: v('fromDate'), toDate: v('toDate'), reason: v('reason') } });
  redirect(`/app/attendance/leave?${r.ok ? 'ok=Request recorded. It now waits for your head of department.' : `error=${encodeURIComponent(r.message ?? 'Could not record the request')}`}`);
}
async function decide(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app/attendance');
  const r = await api('/v1/attendance/leave/decide', { method: 'POST', collegeId: college.collegeId, body: { id: String(f.get('id')), decision: String(f.get('decision')), note: String(f.get('note') ?? '').trim() || undefined } });
  redirect(`/app/attendance/leave?${r.ok ? 'ok=Decision recorded.' : `error=${encodeURIComponent(r.message ?? 'Could not record the decision')}`}`);
}

export default async function Leave({ searchParams }: { searchParams: Promise<{ status?: string; page?: string; ok?: string; error?: string }> }) {
  const f = await searchParams; const status = f.status ?? 'pending';
  const qs = new URLSearchParams({ ...(status ? { status } : {}), ...(f.page ? { page: f.page } : {}) }).toString();
  const [list, over] = await Promise.all([load<Page>('Leave and on-duty', `/v1/attendance/leave?${qs}`), load<Over>('Leave and on-duty', '/v1/attendance/leave/overview')]);
  if (isPage(list)) return list.page;
  if (isPage(over)) return over.page;
  const perms = await getAccess(list.college); const d = list.data; const o = over.data;
  return (
    <div className="page wide-page">
      <h1>Leave and on-duty</h1>
      <p className="page-lede">When a student is away with permission. A teacher records the request, the head of department decides, and an approved day shows on the roll when attendance is taken: on-duty counts as present, leave does not count against the teacher.</p>
      <Flash ok={f.ok} error={f.error} />
      <Stats items={[
        { label: 'Waiting for a decision', value: o.pending, hue: o.pending ? '#ff5701' : '#19b394' }, { label: 'On approved leave today', value: o.approvedNow, hue: '#f5a524' },
        { label: 'On duty today', value: o.onDutyNow, hint: 'sports, events, competitions', hue: '#4361ee' }, { label: 'Requests, last 30 days', value: o.month, hue: '#8a6cff' },
      ]} />
      {perms.has('leave.request') && (
        <details className="gcard gform"><summary>Record a request</summary>
          <div className="gbody"><form action={request}>
            <label>Student admission no.<input name="admissionNo" required placeholder="23BAIDS0001" maxLength={30} /></label>
            <label>Type<select name="kind" defaultValue="leave"><option value="leave">Leave</option><option value="on_duty">On duty</option></select></label>
            <label>From<input name="fromDate" type="date" required /></label><label>To<input name="toDate" type="date" required /></label>
            <label className="grow">Reason<input name="reason" required minLength={3} maxLength={300} placeholder="Fever, family function, inter-college hackathon" /></label>
            <button className="btn small" type="submit">Send for approval</button></form></div></details>
      )}
      <div className="pickrow">{TABS.map(([k, l]) => <Link key={l} className={status === k ? 'pill-opt on' : 'pill-opt'} href={k ? `/app/attendance/leave?status=${k}` : '/app/attendance/leave?status='}>{l}</Link>)}</div>
      {d.rows.length === 0 ? <p className="notice" role="status">{status === 'pending' ? 'Nothing is waiting for a decision.' : 'No requests here.'}</p> : (
        <>
        <TableSearch target="leave-grid" />
        <div className="gcards wide" id="leave-grid" data-grid>{d.rows.map((x) => (
          <article key={x.id} className="gcard" style={hue(x.kind === 'on_duty' ? '#4361ee' : '#f5a524')}>
            <span className="stack">
              <span className="chips"><Chip tone={x.kind === 'on_duty' ? 'info' : 'warn'}>{x.kind === 'on_duty' ? 'On duty' : 'Leave'}</Chip><Chip tone={x.status === 'approved' ? 'good' : x.status === 'rejected' ? 'bad' : undefined}>{x.status}</Chip></span>
              <span className="gt"><Link href={`/app/students/${x.student_id}?tab=attendance`}>{x.full_name}</Link></span>
              <span className="gmeta">{x.admission_no} · {x.program_name}</span>
              <span className="gmeta"><b>{date(x.from_date)}{x.from_date !== x.to_date ? ` to ${date(x.to_date)}` : ''}</b> · {x.days} {x.days === 1 ? 'day' : 'days'}</span>
              <span>{x.reason}</span>
              <span className="gmeta">Raised by {x.requested_by}{x.decided_by ? ` · decided by ${x.decided_by}` : ''}{x.decision_note ? ` · “${x.decision_note}”` : ''}</span>
              {x.status === 'pending' && perms.has('leave.approve') && (
                <form action={decide} style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', marginTop: '.4rem' }}>
                  <input type="hidden" name="id" value={x.id} /><input name="note" placeholder="Reason, if rejecting" maxLength={300} style={{ flex: '1 1 10rem' }} aria-label="Reason for rejecting" />
                  <button className="btn small" type="submit" name="decision" value="approve">Approve</button><button className="btn small ghost" type="submit" name="decision" value="reject">Reject</button>
                </form>)}
            </span>
          </article>))}</div>
        </>
      )}
      <Pager basePath="/app/attendance/leave" params={{ status: f.status }} page={d.page} total={d.total} pageSize={d.pageSize} noun="requests" />
    </div>
  );
}
