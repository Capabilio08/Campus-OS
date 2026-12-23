import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Chip, Flash, Stats, isPage, load } from '../../../../../components/ops';
import { api } from '../../../../../lib/api';
import { date } from '../../../../../lib/format';
import { TableSearch } from '../../../../../components/TableSearch';
import { STATUS_LABEL, STATUS_TONE, TYPE_LABEL, packageOf, type Visit } from '../../../../../lib/placements';

interface Detail extends Visit { applications: { id: string; student_id: string; admission_no: string; full_name: string; program_name: string; cgpa: number | null; status: string }[] }
const TONE = { applied: 'info', shortlisted: 'warn', offered: 'good', rejected: 'bad' } as const;

async function setStatus(f: FormData): Promise<void> {
  'use server';
  const d = String(f.get('driveId'));
  const r = await api(`/v1/placements/applications/${String(f.get('id'))}/status`, { method: 'POST', collegeId: String(f.get('college')), body: { status: String(f.get('status')) } });
  redirect(`/app/placements/drives/${d}${r.ok ? '' : `?error=${encodeURIComponent(r.message ?? 'Failed')}`}`);
}
async function setDrive(f: FormData): Promise<void> {
  'use server';
  const d = String(f.get('driveId'));
  await api(`/v1/placements/drives/${d}/status`, { method: 'POST', collegeId: String(f.get('college')), body: { status: String(f.get('status')) } });
  redirect(`/app/placements/drives/${d}`);
}
async function saveVisit(f: FormData): Promise<void> {
  'use server';
  const d = String(f.get('driveId')); const v = (k: string) => String(f.get(k) ?? '').trim();
  const nullable = (k: string) => v(k) || null;
  const r = await api(`/v1/placements/drives/${d}`, { method: 'PUT', collegeId: String(f.get('college')), body: {
    role: v('role'), website: nullable('website'), visitType: v('visitType'), driveOn: nullable('driveOn'), registrationCloses: nullable('registrationCloses'), packageText: nullable('packageText'),
    ctcLpa: v('ctcLpa') ? Number(f.get('ctcLpa')) : null, venue: nullable('venue'), eligibleBranches: v('eligibleBranches'), skills: v('skills'), eligibility: nullable('eligibility'),
    minCgpa: Number(f.get('minCgpa') || 0), sector: v('sector') || undefined, city: v('city') || undefined } });
  redirect(`/app/placements/drives/${d}${r.ok ? '?ok=Visit updated.' : `?error=${encodeURIComponent(r.message ?? 'Could not update the visit')}`}`);
}
async function apply(f: FormData): Promise<void> {
  'use server';
  const d = String(f.get('driveId'));
  const r = await api(`/v1/placements/drives/${d}/applicants`, { method: 'POST', collegeId: String(f.get('college')), body: { admissionNo: String(f.get('admissionNo')).trim() } });
  redirect(`/app/placements/drives/${d}${r.ok ? '?ok=Applicant added.' : `?error=${encodeURIComponent(r.message ?? 'Could not add')}`}`);
}

export default async function Drive({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params; const f = await searchParams;
  const r = await load<Detail>('Drive', `/v1/placements/drives/${id}`);
  if (isPage(r)) return r.page;
  const d = r.data; const count = (s: string) => d.applications.filter((a) => a.status === s).length;
  const hidden = <><input type="hidden" name="college" value={r.college} /><input type="hidden" name="driveId" value={d.id} /></>;
  return (
    <div className="page wide-page">
      <p className="page-crumb"><Link href="/app/placements/drives">Drives</Link> / {d.company}</p>
      <h1>{d.company}</h1>
      <p className="page-lede">{d.role} · {packageOf(d)} · {d.drive_on ? date(d.drive_on) : 'date to be announced'}{d.min_cgpa > 0 ? ` · minimum CGPA ${d.min_cgpa}` : ''}</p>
      <dl className="kv">
        <div><dt>Status</dt><dd><Chip tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status] ?? d.status}</Chip></dd></div><div><dt>Type</dt><dd>{TYPE_LABEL[d.visit_type] ?? d.visit_type}</dd></div>
        <div><dt>Company website</dt><dd className="kv-long">{d.website ? <a className="link" href={d.website} target="_blank" rel="noopener noreferrer">{d.website.replace(/^https?:\/\//, '')}</a> : '-'}</dd></div>
        <div><dt>Registration closes</dt><dd>{d.registration_closes ? date(d.registration_closes) : '-'}</dd></div><div><dt>Where</dt><dd>{d.venue ?? '-'}</dd></div>
        <div><dt>Open to branches</dt><dd>{d.eligible_branches.length ? d.eligible_branches.join(', ') : 'All branches'}</dd></div><div><dt>Skills they look for</dt><dd>{d.skills.length ? d.skills.join(', ') : '-'}</dd></div>
        <div><dt>Eligibility and selection</dt><dd className="kv-long">{d.eligibility ?? '-'}</dd></div>
      </dl>
      <Flash ok={f.ok} error={f.error} />
      <Stats items={[{ label: 'Applied', value: d.applications.length, hue: '#4361ee' }, { label: 'Shortlisted', value: count('shortlisted'), hue: '#f5a524' }, { label: 'Offers', value: count('offered'), hue: '#19b394' }, { label: 'Not selected', value: count('rejected'), hue: '#d93a00' }]} />
      <div className="pickrow">Status: {Object.keys(STATUS_LABEL).map((s) => (
        <form key={s} action={setDrive} className="rowform">{hidden}<input type="hidden" name="status" value={s} /><button type="submit" className={d.status === s ? 'pill-opt on' : 'pill-opt'} style={{ cursor: 'pointer' }}>{STATUS_LABEL[s]}</button></form>))}</div>
      <details className="gcard gform"><summary>Edit this visit</summary>
        <div className="gbody"><form action={saveVisit}>{hidden}
          <label>Role(s) they are hiring for<input name="role" defaultValue={d.role} required maxLength={120} /></label>
          <label>Company website<input name="website" defaultValue={d.website ?? ''} maxLength={300} /></label>
          <label>Type<select name="visitType" defaultValue={d.visit_type}>{Object.entries(TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Visit date<input name="driveOn" type="date" defaultValue={d.drive_on ?? ''} /></label>
          <label>Registration closes<input name="registrationCloses" type="date" defaultValue={d.registration_closes ?? ''} /></label>
          <label>Package (as shared by the company)<input name="packageText" defaultValue={d.package_text ?? ''} maxLength={100} /></label>
          <label>Package in LPA<input name="ctcLpa" type="number" step="0.1" min="0" defaultValue={d.ctc_lpa ?? ''} /></label>
          <label>Where (campus or online)<input name="venue" defaultValue={d.venue ?? ''} maxLength={120} /></label>
          <label>Open to branches<input name="eligibleBranches" defaultValue={d.eligible_branches.join(', ')} /></label>
          <label>Skills they look for<input name="skills" defaultValue={d.skills.join(', ')} /></label>
          <label>Minimum CGPA<input name="minCgpa" type="number" step="0.1" min="0" max="10" defaultValue={d.min_cgpa} /></label>
          <label>Sector<input name="sector" defaultValue={d.sector ?? ''} maxLength={60} /></label><label>City<input name="city" defaultValue={d.city ?? ''} maxLength={60} /></label>
          <label className="grow">Eligibility and selection process<textarea name="eligibility" rows={3} defaultValue={d.eligibility ?? ''} maxLength={1000} /></label>
          <button className="btn small" type="submit">Save changes</button></form></div></details>
      <details className="gcard gform"><summary>Add an applicant</summary>
        <div className="gbody"><form action={apply}>{hidden}<label>Admission number<input name="admissionNo" required maxLength={30} /></label><button className="btn small" type="submit">Add</button></form></div></details>
      <TableSearch target="applicants-table" />
      <div className="table-wrap" id="applicants-table"><table className="table"><thead><tr><th>Student</th><th>Program</th><th className="num">CGPA</th><th>Status</th><th>Move to</th></tr></thead>
        <tbody>{d.applications.map((a) => (
          <tr key={a.id}><td><Link className="link" href={`/app/students/${a.student_id}`}>{a.full_name}</Link><br /><small>{a.admission_no}</small></td><td>{a.program_name}</td><td className="num">{a.cgpa ?? '-'}</td>
            <td><Chip tone={TONE[a.status as keyof typeof TONE]}>{a.status}</Chip></td>
            <td><span className="chips">{(['shortlisted', 'offered', 'rejected'] as const).filter((s) => s !== a.status).map((s) => (
              <form key={s} action={setStatus} className="rowform">{hidden}<input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value={s} /><button className="btn small ghost" type="submit">{s === 'rejected' ? 'Reject' : s === 'offered' ? 'Offer' : 'Shortlist'}</button></form>))}</span></td></tr>
        ))}</tbody></table></div>
    </div>
  );
}
