import Link from 'next/link';
import { Chip, Flash, hue, isPage, load } from '../../../../components/ops';
import { date } from '../../../../lib/format';
import { TableSearch } from '../../../../components/TableSearch';

interface Card { offeringId: string; course_code: string; title: string; section: string; students: number; entered: number; faculty_name: string; submittedAt: string | null }

export default async function Review({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const f = await searchParams;
  const r = await load<Card[]>('Review marks', '/v1/exams/marks/reviews');
  if (isPage(r)) return r.page;
  return (
    <div className="page wide-page">
      <h1>Review marks</h1>
      <p className="page-lede">Mark sheets your teachers have submitted. Open one, check it, then approve it (it locks) or send it back with a note.</p>
      <Flash ok={f.ok} />
      {r.data.length === 0 ? <p className="notice" role="status">Nothing is waiting for you.</p> : (
        <>
        <TableSearch target="review-grid" />
        <div className="gcards wide" id="review-grid" data-grid>{r.data.map((c) => (
          <Link key={c.offeringId} href={`/app/exams/marks/sheet?offeringId=${c.offeringId}`} className="gcard" style={hue('#f5a524')}>
            <span className="stack"><span className="gcode">{c.course_code} · submitted {date(c.submittedAt)}</span><span className="gt">{c.title}</span><span className="gmeta">{c.faculty_name} · {c.section} · {c.students} students</span><span className="chips"><Chip tone="warn">Waiting for you</Chip></span></span>
          </Link>))}</div>
        </>
      )}
    </div>
  );
}
