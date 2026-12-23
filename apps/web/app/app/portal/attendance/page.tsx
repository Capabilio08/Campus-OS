import { BarList, Tiles } from '../../../../components/insights';
import { PortalNotice } from '../../../../components/portal';
import { portal } from '../../../../lib/portal';

interface Attendance { minimum: number; overall: number | null; held: number; attended: number; short: boolean; courses: { course_code: string; title: string; held: number; attended: number; percent: number; short: boolean }[] }

export default async function PortalAttendance() {
  const { res } = await portal<Attendance>('attendance');
  const a = res?.data;
  return (
    <div className="page">
      <h1>My attendance</h1>
      {!a ? <PortalNotice message={res?.message ?? null} /> : (
        <>
          <Tiles items={[{ label: 'Overall attendance', value: a.overall === null ? '-' : `${a.overall}%`, hint: a.short ? `Below the ${a.minimum}% minimum` : `Minimum is ${a.minimum}%` }, { label: 'Classes attended', value: a.attended }, { label: 'Classes held', value: a.held }]} />
          <section className="panel" style={{ marginTop: '1rem' }}><h2>By course, this semester</h2>
            <BarList max={100} empty="No attendance recorded yet." rows={a.courses.map((x) => ({ label: `${x.course_code} · ${x.title}`, value: x.percent, note: `% (${x.attended}/${x.held})${x.short ? ' short' : ''}` }))} />
          </section>
        </>
      )}
    </div>
  );
}
