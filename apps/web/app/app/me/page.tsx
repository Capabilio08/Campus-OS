import { redirect } from 'next/navigation';
import { Avatar } from '../../../components/Avatar';
import { Ring } from '../../../components/attendance';
import { Chip, Flash, hue, isPage, load } from '../../../components/ops';
import { api, apiUpload } from '../../../lib/api';
import { getAccess } from '../../../lib/access';
import { getCollege } from '../../../lib/context';
import { date } from '../../../lib/format';

interface Me {
  userId: string; staffId: string | null; fullName: string; email: string | null; employeeNo: string | null; designation: string | null; department: string | null; joinedOn: string | null; photoDocumentId: string | null;
  publications: { id: string; title: string; kind: string; url: string | null; venue: string | null; year: number | null }[];
  profile: { headline: string | null; bio: string | null; expertise: string[]; qualifications: string | null; experience_years: number | null; office_room: string | null; office_hours: string | null; capabilio_url: string | null };
  completeness: { percent: number; missing: string[] };
}

async function save(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app');
  const v = (k: string) => String(f.get(k) ?? '').trim();
  const years = v('experienceYears');
  const r = await api('/v1/me/profile', { method: 'POST', collegeId: college.collegeId, body: {
    headline: v('headline'), bio: v('bio'), qualifications: v('qualifications'), officeRoom: v('officeRoom'), officeHours: v('officeHours'), capabilioUrl: v('capabilioUrl'),
    experienceYears: years === '' ? null : Number(years), expertise: v('expertise').split(',').map((x) => x.trim()).filter(Boolean) } });
  redirect(`/app/me?${r.ok ? 'ok=Profile saved.' : `error=${encodeURIComponent(r.message ?? 'Could not save')}`}`);
}
async function addPub(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app');
  const v = (k: string) => String(f.get(k) ?? '').trim();
  const r = await api('/v1/me/publications', { method: 'POST', collegeId: college.collegeId, body: { title: v('title'), kind: v('kind'), url: v('url'), venue: v('venue'), year: v('year') === '' ? null : Number(v('year')) } });
  redirect(`/app/me?${r.ok ? 'ok=Added to your profile.' : `error=${encodeURIComponent(r.message ?? 'Could not add')}`}#publications`);
}
async function removePub(f: FormData): Promise<void> {
  'use server';
  const college = await getCollege();
  if (!college) redirect('/app');
  await api(`/v1/me/publications/${String(f.get('id'))}`, { method: 'DELETE', collegeId: college.collegeId });
  redirect('/app/me#publications');
}
async function uploadPhoto(f: FormData): Promise<void> {
  'use server';
  const file = f.get('file'); const staffId = String(f.get('staffId'));
  if (!(file instanceof File) || file.size === 0) redirect('/app/me?error=Choose a photo first');
  const out = new FormData(); out.set('entityType', 'staff'); out.set('entityId', staffId); out.set('typeCode', 'profile_photo'); out.set('file', file, file.name);
  const r = await apiUpload('/v1/documents/upload', out, String(f.get('college')));
  redirect(`/app/me?${r.ok ? 'ok=Photo updated.' : `error=${encodeURIComponent(r.message ?? 'Upload failed')}`}`);
}

export default async function MyProfile({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const f = await searchParams;
  const r = await load<Me>('My profile', '/v1/me/profile');
  if (isPage(r)) return r.page;
  const m = r.data; const p = m.profile;
  const canEdit = (await getAccess(r.college)).has('profile.edit');
  return (
    <div className="home hh">
      <h1 style={{ fontSize: 'clamp(2rem, 1.4rem + 2.4vw, 3.1rem)' }}>My profile</h1>
      <p className="page-lede">This is how colleagues, your head of department and the administration see you. You write it yourself when your administrator has given your role access.</p>
      <Flash ok={f.ok} error={f.error} />
      {!canEdit && <p className="notice" role="status"><b>Your role cannot edit this yet.</b> Your administrator decides who may write their own profile and bio. Ask them to switch on “Write and update your own staff profile” for your role. Until then you can see your profile but changes will not be saved.</p>}
      <div className="me-grid">
        <aside className="gcard me-card" style={hue('#ff5701')}>
          <div className="stack" style={{ justifyItems: 'center', textAlign: 'center' }}>
            <Avatar name={m.fullName} photoDocumentId={m.photoDocumentId} size={112} />
            <h2 className="gt" style={{ fontSize: '1.4rem' }}>{m.fullName}</h2>
            <span className="gmeta">{[m.designation, m.department].filter(Boolean).join(' · ') || 'No staff record yet'}</span>
            {p.headline && <p style={{ margin: 0, fontStyle: 'italic' }}>{p.headline}</p>}
            <span className="chips" style={{ justifyContent: 'center' }}>{m.employeeNo && <Chip>{m.employeeNo}</Chip>}{m.joinedOn && <Chip>Joined {date(m.joinedOn)}</Chip>}</span>
            {m.staffId && (
              <form action={uploadPhoto} className="gform" style={{ margin: '.4rem 0 0', width: '100%' }}>
                <input type="hidden" name="college" value={r.college} /><input type="hidden" name="staffId" value={m.staffId} />
                <input type="file" name="file" accept="image/*" required aria-label="Choose a photo" /><button className="btn small ghost" type="submit" style={{ marginTop: '.5rem' }}>{m.photoDocumentId ? 'Change photo' : 'Add photo'}</button>
              </form>)}
          </div>
        </aside>
        <div className="me-main">
          <section className="gcard" style={hue(m.completeness.percent === 100 ? '#19b394' : '#f5a524')} aria-label="Profile completeness">
            <div className="stack" style={{ gridAutoFlow: 'column', alignItems: 'center', justifyContent: 'start', gap: '1rem' }}>
              <Ring percent={m.completeness.percent} color={m.completeness.percent === 100 ? '#19b394' : '#f5a524'} />
              <span><span className="gt">{m.completeness.percent === 100 ? 'Your profile is complete' : `Your profile is ${m.completeness.percent}% complete`}</span><br />
                <span className="gmeta">{m.completeness.missing.length ? `Still to add: ${m.completeness.missing.join(', ')}.` : 'Thank you. Students and colleagues can see who you are.'}</span></span>
            </div>
          </section>
          <form action={save} className="gcard me-form">
            <h3 className="gt">About you</h3>
            <label>One-line headline<input name="headline" defaultValue={p.headline ?? ''} maxLength={120} placeholder="Teaches databases and makes them less scary" /></label>
            <label>Short bio<textarea name="bio" rows={5} defaultValue={p.bio ?? ''} maxLength={1200} placeholder="What you teach, what you care about, what students can come to you for." /></label>
            <label>Areas of expertise <small>separate with commas</small><input name="expertise" defaultValue={p.expertise.join(', ')} placeholder="SQL, Distributed systems, Teaching" /></label>
            <h3 className="gt" style={{ marginTop: '.6rem' }}>Teaching details</h3>
            <div className="me-two">
              <label>Qualifications<input name="qualifications" defaultValue={p.qualifications ?? ''} maxLength={300} placeholder="M.Tech, Ph.D (pursuing)" /></label>
              <label>Years of experience<input name="experienceYears" type="number" min={0} max={60} defaultValue={p.experience_years ?? ''} /></label>
              <label>Office room<input name="officeRoom" defaultValue={p.office_room ?? ''} maxLength={40} placeholder="Block B, 204" /></label>
              <label>Office hours<input name="officeHours" defaultValue={p.office_hours ?? ''} maxLength={120} placeholder="Tue and Thu, 2 to 4 pm" /></label>
            </div>
            <label>Your Capabilio profile <small>link to your page on capabilio.online</small><input name="capabilioUrl" type="url" defaultValue={p.capabilio_url ?? ''} placeholder="https://www.capabilio.online/..." /></label>
            <button className="btn" type="submit" style={{ justifySelf: 'start' }}>Save profile</button>
          </form>
          <section className="gcard me-form" id="publications" style={hue('#4361ee')} aria-label="Publications and research">
            <h3 className="gt">Papers, research and thesis</h3>
            <p className="gmeta" style={{ margin: 0 }}>Add anything you have published or written, with a link if it is online. It shows on your profile for colleagues and students.</p>
            {m.publications.length > 0 && (
              <ul className="pubs">{m.publications.map((x) => (
                <li key={x.id}><span><b>{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> : x.title}</b><small>{[x.kind, x.venue, x.year].filter(Boolean).join(' · ')}</small></span>
                  <form action={removePub}><input type="hidden" name="id" value={x.id} /><button className="btn small ghost" type="submit" aria-label={`Remove ${x.title}`}>Remove</button></form></li>
              ))}</ul>
            )}
            <form action={addPub} className="me-form" style={{ padding: 0, border: 0, boxShadow: 'none' }}>
              <div className="me-two">
                <label>Title<input name="title" required minLength={2} maxLength={200} placeholder="Indexing strategies for large tables" /></label>
                <label>Type<select name="kind" defaultValue="paper"><option value="paper">Paper</option><option value="thesis">Thesis</option><option value="research">Research project</option><option value="book">Book or chapter</option><option value="patent">Patent</option><option value="other">Other</option></select></label>
                <label>Journal, conference or university<input name="venue" maxLength={120} /></label>
                <label>Year<input name="year" type="number" min={1950} max={2100} /></label>
              </div>
              <label>Link <small>optional</small><input name="url" type="url" placeholder="https://" /></label>
              <button className="btn small" type="submit" style={{ justifySelf: 'start' }}>Add to my profile</button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
