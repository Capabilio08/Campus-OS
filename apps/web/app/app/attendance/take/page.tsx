import Link from 'next/link';
import { redirect } from 'next/navigation';
import { RollCall } from '../../../../components/RollCall';
import { Flash, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { getCollege } from '../../../../lib/context';

interface Roster { offering: { id: string; course_code: string; title: string; section: string }; held_on: string; period: number; taken: boolean; students: { id: string; admission_no: string; full_name: string; present: boolean; away: 'leave' | 'on_duty' | null }[] }

async function save(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app/attendance');
  const offeringId = String(f.get('offeringId')); const heldOn = String(f.get('heldOn')); const period = Number(f.get('period'));
  const r = await api<{ present: number; absent: number; percent: number }>('/v1/attendance/take', { method: 'POST', collegeId: college.collegeId, body: { offeringId, heldOn, period, absentIds: f.getAll('absent').map(String) } });
  const q = `offeringId=${offeringId}&period=${period}&date=${heldOn}`;
  redirect(r.ok ? `/app/attendance/class?${q}&ok=${encodeURIComponent(`Saved. ${r.data?.present} present, ${r.data?.absent} absent (${r.data?.percent}%).`)}` : `/app/attendance/take?${q}&error=${encodeURIComponent(r.message ?? 'Could not save')}`);
}

export default async function Take({ searchParams }: { searchParams: Promise<{ offeringId?: string; period?: string; date?: string; error?: string }> }) {
  const f = await searchParams;
  if (!f.offeringId) redirect('/app/attendance/mine');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const date = f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.date) ? f.date : today; const period = Number(f.period) || 0;
  const r = await load<Roster>('Take attendance', `/v1/attendance/roster?offeringId=${f.offeringId}&date=${date}&period=${period}`);
  if (isPage(r)) return r.page;
  const d = r.data;
  if (d.taken) redirect(`/app/attendance/class?offeringId=${f.offeringId}&period=${period}&date=${date}`);
  return (
    <div className="page wide-page">
      <p className="page-crumb"><Link href="/app/attendance/mine">My classes</Link> / Take attendance</p>
      <h1>{d.offering.title}</h1>
      <p className="page-lede">{d.offering.course_code} · {d.offering.section} · {date}{period ? ` · period ${period}` : ''}. The time you submit is recorded.</p>
      <Flash error={f.error} />
      <RollCall students={d.students} action={save} fields={{ offeringId: f.offeringId, heldOn: date, period: String(period) }} />
    </div>
  );
}
