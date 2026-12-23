import Link from 'next/link';
import { ClassCard, type LiveClass, type Summary } from '../../../../components/attendance';
import { LiveRefresh } from '../../../../components/LiveRefresh';
import { Stats, isPage, load } from '../../../../components/ops';

interface Board { date: string; time: string; summary: Summary; classes: LiveClass[] }

export default async function MyClasses({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const f = await searchParams;
  const r = await load<Board>('My classes', `/v1/attendance/mine${f.date ? `?date=${encodeURIComponent(f.date)}` : ''}`);
  if (isPage(r)) return r.page;
  const b = r.data; const s = b.summary; const pending = s.scheduled - s.taken;
  return (
    <div className="page wide-page">
      <div className="page-head"><h1>My classes</h1><div className="page-actions"><LiveRefresh enabled={!f.date || f.date === b.date} /></div></div>
      <p className="page-lede">{s.scheduled === 0 ? 'No classes are assigned to you on this day.' : pending === 0 ? 'You have taken attendance for every class today.' : `${pending} of your ${s.scheduled} classes still need attendance.`} Open a class when it starts and tap the students who are absent.</p>
      <Stats items={[{ label: 'My classes', value: s.scheduled, hue: '#4361ee' }, { label: 'Taken', value: s.taken, hue: '#19b394' }, { label: 'Still to take', value: pending, hue: pending ? '#ff5701' : '#19b394' }]} />
      <div className="cls-grid">{b.classes.map((c) => <ClassCard key={c.slotId} c={c} date={b.date} />)}</div>
      {b.classes.length === 0 && <p className="notice" role="status">Nothing on your timetable. Ask your head of department if this is a mistake. <Link className="link" href="/app/attendance">See the live board</Link></p>}
    </div>
  );
}
