import Link from 'next/link';
import { BarGauge, Empty, GF, GOOD_HIGH, GOOD_LOW, Gauge, Panel, Stat, TimeSeries } from '../../../components/grafana';
import { RangeNav } from '../../../components/RangeNav';
import { LiveRefresh } from '../../../components/LiveRefresh';
import { isPage, load } from '../../../components/ops';
import { getCollege } from '../../../lib/context';
import { inrShort } from '../../../lib/format';

interface Pt { day: string; value: number }
interface Data {
  days: number; generatedAt: string;
  attendance?: { board: { scheduled: number; taken: number; waiting: number; missed: number; averagePercent: number | null }; rail: { period: number; label: string; total: number; taken: number }[]; overview: { students: number; overall: number | null; shortage: number; byProgram: { program: string; percent: number; shortage: number }[]; weakCourses: { course_code: string; percent: number }[] } };
  fees?: { collected: Pt[]; collectedTotal: number; payments: { unreconciled: { count: number; amount: number }; byMethod: { method: string; amount: number }[] } };
  exams?: { passPercent: number | null; avgSgpa: number | null; withBacklogs: number; byProgram: { program: string; avgSgpa: number; passPercent: number }[] };
  library?: { issued: Pt[]; returned: Pt[]; overdue: number; out: number };
  hostel?: { blocks: { name: string; capacity: number; occupied: number }[]; residents: number; openComplaints: number };
  transport?: { routes: number; riders: number; capacity: number; list: { name: string; riders: number; capacity: number }[] };
  placements?: { offers: number; placedStudents: number; avgCtc: number | null; topRecruiters: { company: string; offers: number }[] };
}
const RANGES = [7, 14, 30, 90];
const pts = (a: Pt[]) => a.map((p) => ({ x: p.day, y: p.value }));

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const f = await searchParams; const days = RANGES.includes(Number(f.days)) ? Number(f.days) : 30;
  const college = await getCollege();
  const r = await load<Data>('Dashboard', `/v1/dashboard?days=${days}`);
  if (isPage(r)) return r.page;
  const d = r.data; const a = d.attendance; const fe = d.fees; const ex = d.exams; const lib = d.library; const h = d.hostel; const t = d.transport; const pl = d.placements;
  const none = !a && !fe && !ex && !lib && !h && !t && !pl;
  const occ = h && h.blocks.reduce((n, b) => n + b.capacity, 0) ? Math.round((h.residents / h.blocks.reduce((n, b) => n + b.capacity, 0)) * 100) : null;
  const bus = t && t.capacity ? Math.round((t.riders / t.capacity) * 100) : null;
  return (
    <div className="home hh">
      <h1 style={{ fontSize: 'clamp(2rem, 1.4rem + 2.4vw, 3.1rem)' }}>Dashboard</h1>
      <p className="page-lede">The whole college at a glance. Panels show only what your role may see, and update by themselves.</p>
      {none ? <p className="notice" role="status">No dashboard panels are available for your role yet. Ask your administrator.</p> : (
        <div className="gf">
          <div className="gf-bar"><h2>{college?.collegeName} · Overview</h2><span className="grow" /><RangeNav ranges={RANGES} current={days} base="/app/dashboard" />
                        <LiveRefresh seconds={30} /></div>
          <div className="gf-grid12">
            {a && <Stat label="Classes with attendance today" value={`${a.board.taken}/${a.board.scheduled}`} color={a.board.missed ? GF.orange : GF.green} sub={`${a.board.waiting} waiting · ${a.board.missed} never taken`} />}
            {a && <Stat label="Present on average (today)" value={a.board.averagePercent ?? '-'} unit={a.board.averagePercent === null ? '' : '%'} color={a.board.averagePercent === null ? GF.blue : a.board.averagePercent >= 90 ? GF.green : a.board.averagePercent >= 75 ? GF.yellow : GF.red} sub="across classes marked so far" />}
            {a && <Stat label="Students below minimum" value={a.overview.shortage.toLocaleString('en-IN')} color={a.overview.shortage ? GF.red : GF.green} sub={`of ${a.overview.students.toLocaleString('en-IN')} tracked`} />}
            {fe && <Stat label={`Fees collected, ${days} days`} value={inrShort(fe.collectedTotal)} color={GF.blue} spark={fe.collected.map((p) => p.value)} />}
            {fe && <Stat label="Payments waiting to match" value={fe.payments.unreconciled.count.toLocaleString('en-IN')} color={fe.payments.unreconciled.count ? GF.yellow : GF.green} sub={inrShort(fe.payments.unreconciled.amount)} />}
            {lib && <Stat label="Library books overdue" value={lib.overdue} color={lib.overdue ? GF.red : GF.green} sub={`${lib.out} on loan`} />}
            {h && <Stat label="Open hostel complaints" value={h.openComplaints} color={h.openComplaints ? GF.orange : GF.green} />}
            {pl && <Stat label="Offers made" value={pl.offers} color={GF.purple} sub={`${pl.placedStudents} students placed${pl.avgCtc ? ` · avg ₹${pl.avgCtc} LPA` : ''}`} />}

            {fe && <Panel title="Fees collected per day" span={8}><TimeSeries unit="" series={[{ name: 'Collected (₹)', color: GF.blue, points: pts(fe.collected) }]} /></Panel>}
            {(occ !== null || bus !== null || a?.overview.overall != null || ex?.passPercent != null) && (
              <Panel title="Health" span={4}><div className="gf-gauges">
                {a?.overview.overall != null && <Gauge value={a.overview.overall} label="Attendance" />}
                {ex?.passPercent != null && <Gauge value={ex.passPercent} label="Semester pass rate" />}
                {occ !== null && <Gauge value={occ} label="Hostel beds filled" thresholds={GOOD_LOW} />}
                {bus !== null && <Gauge value={bus} label="Bus seats filled" thresholds={GOOD_LOW} />}
              </div></Panel>
            )}

            {a && <Panel title="Attendance taken by period, today" span={6} hint="Share of that period's classes that have attendance"><BarGauge rows={a.rail.map((p) => ({ label: p.label, value: p.total ? Math.round((p.taken / p.total) * 100) : 0 }))} /></Panel>}
            {a && <Panel title="Average attendance by program" span={6} hint="Lowest first"><BarGauge rows={a.overview.byProgram.slice(0, 10).map((p) => ({ label: p.program, value: p.percent }))} /></Panel>}

            {ex && <Panel title="Semester pass rate by program" span={6}><BarGauge rows={ex.byProgram.map((p) => ({ label: p.program, value: p.passPercent })).sort((x, y) => x.value - y.value).slice(0, 10)} /></Panel>}
            {lib && <Panel title="Library: issued and returned per day" span={6}><TimeSeries series={[{ name: 'Issued', color: GF.teal, points: pts(lib.issued) }, { name: 'Returned', color: GF.orange, points: pts(lib.returned) }]} height={190} /></Panel>}

            {pl && <Panel title="Offers by company" span={4}>{pl.topRecruiters.length ? <BarGauge rows={pl.topRecruiters.map((x) => ({ label: x.company, value: x.offers }))} max={Math.max(1, ...pl.topRecruiters.map((x) => x.offers))} unit="" fixed={GF.purple} /> : <Empty>No offers yet</Empty>}</Panel>}
            {t && <Panel title="Bus seats filled by route" span={4}><BarGauge rows={t.list.map((x) => ({ label: x.name.replace(/^Route \d+ - /, ''), value: Math.round((x.riders / x.capacity) * 100) }))} thresholds={GOOD_LOW} /></Panel>}
            {h && <Panel title="Hostel beds filled by block" span={4}><BarGauge rows={h.blocks.map((b) => ({ label: `Block ${b.name}`, value: b.capacity ? Math.round((b.occupied / b.capacity) * 100) : 0 }))} thresholds={GOOD_LOW} /></Panel>}
            {a && <Panel title="Courses with the lowest attendance" span={12}><table><thead><tr><th>Course</th><th className="num">Attendance</th></tr></thead><tbody>{a.overview.weakCourses.map((c) => <tr key={c.course_code}><td>{c.course_code}</td><td className="num">{c.percent}%</td></tr>)}</tbody></table></Panel>}
          </div>
        </div>
      )}
    </div>
  );
}
