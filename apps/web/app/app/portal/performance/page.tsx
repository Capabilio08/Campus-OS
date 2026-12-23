import { BarList, Tiles } from '../../../../components/insights';
import { PortalNotice } from '../../../../components/portal';
import { portal } from '../../../../lib/portal';

interface Perf { source: string; overall_score: number; aptitude: number; coding: number; communication: number; domain_skills: number; problem_solving: number; arena_rating: number; challenges_solved: number; streak_days: number; college_percentile: number; trend: number[] }

export default async function PortalPerformance() {
  const { res } = await portal<Perf>('performance');
  const p = res?.data;
  return (
    <div className="page">
      <h1>My Capabilio performance</h1>
      {res && !res.ok ? <PortalNotice message={res.message} /> : !p ? <p className="notice" role="status">No Capabilio performance data yet.</p> : (
        <>
          {p.source === 'sample' && <p className="notice" role="status"><strong>Sample data.</strong> These figures are placeholders until the Capabilio portal is connected.</p>}
          <Tiles items={[{ label: 'Overall score', value: p.overall_score, hint: `Top ${100 - p.college_percentile}% of the college` }, { label: 'Arena rating', value: p.arena_rating }, { label: 'Challenges solved', value: p.challenges_solved }, { label: 'Current streak', value: `${p.streak_days} days` }]} />
          <div className="panels">
            <section className="panel"><h2>Skills</h2><BarList max={100} rows={[{ label: 'Aptitude', value: p.aptitude }, { label: 'Coding', value: p.coding }, { label: 'Communication', value: p.communication }, { label: 'Domain skills', value: p.domain_skills }, { label: 'Problem solving', value: p.problem_solving }]} /></section>
            <section className="panel"><h2>Last six months</h2><BarList max={100} rows={p.trend.map((v, i) => ({ label: i === p.trend.length - 1 ? 'Now' : `${p.trend.length - 1 - i} month${p.trend.length - 1 - i === 1 ? '' : 's'} ago`, value: v }))} /></section>
          </div>
        </>
      )}
    </div>
  );
}
