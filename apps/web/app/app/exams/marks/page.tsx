import Link from 'next/link';
import { Chip, Stats, hue, isPage, load } from '../../../../components/ops';

interface Card { offeringId: string; course_code: string; title: string; isLab: boolean; section: string; students: number; entered: number; status: 'not_started' | 'draft' | 'submitted' | 'approved' | 'returned'; note: string | null }
const STATUS_TEXT: Record<Card['status'], { label: string; tone?: 'good' | 'warn' | 'bad' | 'info'; color: string }> = {
  not_started: { label: 'Not started', color: '#9aa0b4' }, draft: { label: 'Draft', tone: 'info', color: '#4361ee' }, submitted: { label: 'With head of department', tone: 'warn', color: '#f5a524' },
  approved: { label: 'Approved and locked', tone: 'good', color: '#19b394' }, returned: { label: 'Sent back to you', tone: 'bad', color: '#d93a00' },
};

export default async function MyMarks() {
  const r = await load<Card[]>('Enter marks', '/v1/exams/marks/mine');
  if (isPage(r)) return r.page;
  const cards = r.data; const n = (s: Card['status']) => cards.filter((c) => c.status === s).length;
  return (
    <div className="page wide-page">
      <h1>Enter marks</h1>
      <p className="page-lede">Internal marks for the classes you teach. Save a draft as often as you like, then submit the sheet to your head of department. Once approved it is locked.</p>
      <Stats items={[{ label: 'My classes', value: cards.length, hue: '#4361ee' }, { label: 'To do', value: n('not_started') + n('draft') + n('returned'), hue: '#ff5701' }, { label: 'With head of department', value: n('submitted'), hue: '#f5a524' }, { label: 'Approved', value: n('approved'), hue: '#19b394' }]} />
      {cards.length === 0 ? <p className="notice" role="status">No class is assigned to you this year.</p> : (
        <div className="gcards wide">{cards.map((c) => {
          const st = STATUS_TEXT[c.status];
          return (
            <Link key={c.offeringId} href={`/app/exams/marks/sheet?offeringId=${c.offeringId}`} className="gcard" style={hue(st.color)}>
              <span className="stack"><span className="gcode">{c.course_code} · {c.isLab ? 'Lab' : 'Theory'}</span><span className="gt">{c.title}</span><span className="gmeta">{c.section} · {c.students} students</span>
                <span className="gbar" aria-hidden="true"><span style={{ width: `${c.students ? (c.entered / c.students) * 100 : 0}%`, background: 'var(--h)' }} /></span>
                <span className="gmeta">{c.entered} of {c.students} entered</span>
                <span className="chips"><Chip tone={st.tone}>{st.label}</Chip></span>{c.status === 'returned' && c.note && <span className="gmeta">“{c.note}”</span>}</span>
            </Link>);
        })}</div>
      )}
    </div>
  );
}
