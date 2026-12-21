import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Chip, Flash, hue, isPage, load } from '../../../../components/ops';
import { api } from '../../../../lib/api';
import { date } from '../../../../lib/format';
import { TableSearch } from '../../../../components/TableSearch';
import { STATUS_LABEL, STATUS_TONE, TYPE_LABEL, packageOf, type Visit } from '../../../../lib/placements';

interface Drive extends Visit { applicants: number; shortlisted: number; offers: number }

async function add(f: FormData): Promise<void> {
  'use server';
  const v = (k: string) => String(f.get(k) ?? '').trim() || undefined;
  const r = await api<{ id: string }>('/v1/placements/drives', { method: 'POST', collegeId: String(f.get('college')), body: {
    company: v('company'), role: v('role'), website: v('website'), visitType: v('visitType'), status: v('status'), driveOn: v('driveOn'), registrationCloses: v('registrationCloses'),
    packageText: v('packageText'), ctcLpa: v('ctcLpa') ? Number(f.get('ctcLpa')) : undefined, venue: v('venue'), eligibleBranches: v('eligibleBranches'), skills: v('skills'),
    eligibility: v('eligibility'), minCgpa: Number(f.get('minCgpa') || 0), sector: v('sector'), city: v('city') } });
  redirect(r.ok && r.data ? `/app/placements/drives/${r.data.id}?ok=${encodeURIComponent('Company visit saved.')}` : `/app/placements/drives?error=${encodeURIComponent(r.message ?? 'Could not save the visit')}`);
}

export default async function Drives({ searchParams }: { searchParams: Promise<{ status?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Drive[]>('Drives', `/v1/placements/drives${f.status ? `?status=${f.status}` : ''}`);
  if (isPage(r)) return r.page;
  return (
    <div className="page wide-page">
      <h1>Drives</h1>
      <p className="page-lede">Each company visit. Open one to see who registered and record who is shortlisted or offered. Students register from the same visit they see on capabilio.online.</p>
      <Flash error={f.error} />
      <div className="pickrow">{[['', 'All'], ...Object.entries(STATUS_LABEL)].map(([v, l]) => <Link key={l} className={(f.status ?? '') === v ? 'pill-opt on' : 'pill-opt'} href={v ? `/app/placements/drives?status=${v}` : '/app/placements/drives'}>{l}</Link>)}</div>
      <details className="gcard gform"><summary>Record a company visit</summary>
        <div className="gbody"><form action={add}><input type="hidden" name="college" value={r.college} />
          <label>Company *<input name="company" required maxLength={120} placeholder="Infosys" /></label>
          <label>Role(s) they are hiring for *<input name="role" required maxLength={120} placeholder="Systems Engineer, Analyst" /></label>
          <label>Company website <small>(students read about the company before registering)</small><input name="website" maxLength={300} placeholder="infosys.com" /></label>
          <label>Type *<select name="visitType" defaultValue="job">{Object.entries(TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Visit date<input name="driveOn" type="date" /></label>
          <label>Registration closes<input name="registrationCloses" type="date" /></label>
          <label>Package (as shared by the company)<input name="packageText" maxLength={100} placeholder="₹4.5–8 LPA" /></label>
          <label>Package in LPA <small>(a number, for placement statistics)</small><input name="ctcLpa" type="number" step="0.1" min="0" /></label>
          <label>Where (campus or online)<input name="venue" maxLength={120} placeholder="Seminar Hall A" /></label>
          <label>Open to branches <small>(comma-separated; blank = all)</small><input name="eligibleBranches" placeholder="CSE, ECE, IT" /></label>
          <label>Skills they look for <small>(comma-separated)</small><input name="skills" /></label>
          <label>Minimum CGPA<input name="minCgpa" type="number" step="0.1" min="0" max="10" defaultValue={0} /></label>
          <label>Status *<select name="status" defaultValue="registration_open">{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Sector<input name="sector" maxLength={60} /></label><label>City<input name="city" maxLength={60} /></label>
          <label className="grow">Eligibility and selection process<textarea name="eligibility" rows={3} maxLength={1000} placeholder="60%+ throughout, no active backlogs. Aptitude → Technical → HR." /></label>
          <button className="btn small" type="submit">Save company visit</button></form></div></details>
      <TableSearch target="drives-grid" />
      <div className="gcards wide" id="drives-grid" data-grid>
        {r.data.map((x) => (
          <Link key={x.id} href={`/app/placements/drives/${x.id}`} className="gcard" style={hue(x.status === 'completed' ? '#19b394' : x.status === 'ongoing' ? '#f5a524' : x.status === 'cancelled' ? '#d93a00' : '#4361ee')}>
            <span className="stack"><span className="gcode">{x.drive_on ? date(x.drive_on) : 'Date to be announced'}{x.city || x.sector ? ` · ${x.city ?? x.sector}` : ''}</span><span className="gt">{x.company}</span><span className="gmeta">{x.role} · {packageOf(x)}{x.min_cgpa > 0 ? ` · CGPA ${x.min_cgpa}+` : ''}</span>
              <span className="chips"><Chip tone={STATUS_TONE[x.status]}>{STATUS_LABEL[x.status] ?? x.status}</Chip>{x.registration_closes && <Chip>Registration closes {date(x.registration_closes)}</Chip>}<Chip>{x.applicants} applied</Chip><Chip>{x.shortlisted} shortlisted</Chip><Chip tone={x.offers ? 'good' : undefined}>{x.offers} offers</Chip></span></span>
          </Link>))}
      </div>
    </div>
  );
}
