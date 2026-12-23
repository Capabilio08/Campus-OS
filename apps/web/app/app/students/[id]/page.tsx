import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { Avatar } from '../../../../components/Avatar';
import { PrintButton } from '../../../../components/PrintButton';
import { BarList, Tiles } from '../../../../components/insights';
import { TableSearch } from '../../../../components/TableSearch';
import { StayTravelForms, type CampusOptions } from '../../../../components/StayTravelForms';
import { api, apiUpload } from '../../../../lib/api';
import { getAccess } from '../../../../lib/access';
import { getCollege } from '../../../../lib/context';
import { ROLE_LABEL, dash, date, inr } from '../../../../lib/format';

interface Profile {
  id: string; admission_no: string; roll_no: string | null; full_name: string; email: string | null; status: string; dob: string | null; gender: string | null;
  student_phone: string | null; parent_phone: string | null; father_name: string | null; mother_name: string | null;
  program_name: string; stream: string | null; degree_name: string | null; duration_years: number; year_label: string; year_of_study: number; current_semester: number;
  application_id: string | null; photo_document_id: string | null; has_login: boolean; timeline: { kind: string; note: string | null; created_at: string; actor: string | null }[];
}
interface Course { course_code: string; title: string; credits: number; mid1: number | null; mid2: number | null; lab_internal: number | null; internal_total: number | null; external_marks: number | null; total_marks: number | null; grade: string | null; status: string }
interface Block { semester: number; year_label: string; sgpa: number | null; credits_registered: number; credits_earned: number; result: string; courses: Course[] }
interface Academics { cgpa: number | null; credits_earned: number; credits_registered: number; backlogs: { course_code: string; title: string; semester: number; year_label: string; status: string }[]; years: { id: string; label: string }[]; semesters: Block[]; ongoing: Block | null }
interface Fees { summary: { total_due: number; total_paid: number; outstanding: number; overdue: number; fines_outstanding: number }; byType: { fee_type: string; due: number; paid: number; outstanding: number }[]; items: { id: string; academic_year: string; fee_type: string; description: string; amount_due: number; amount_paid: number; outstanding: number; due_on: string; paid_on: string | null; receipt_no: string | null; status: string; overdue: boolean }[] }
interface Attendance { minimum: number; overall: number | null; held: number; attended: number; short: boolean; courses: { course_code: string; title: string; held: number; attended: number; percent: number; short: boolean }[] }
interface Campus { residence: string | null; hostel_block: string | null; room_no: string | null; transport: string | null; bus_route: string | null; bus_stop: string | null; dues: { fee_type: string; description: string; outstanding: number; due_on: string; overdue: boolean }[]; total_outstanding: number }
interface Perf { source: string; overall_score: number; aptitude: number; coding: number; communication: number; domain_skills: number; problem_solving: number; arena_rating: number; challenges_solved: number; streak_days: number; college_percentile: number; trend: number[] }
interface Remark { id: string; category: string; sentiment: string; body: string; author: string | null; author_role: string; created_at: string }

function campusBack(id: string, r: { ok: boolean; message: string | null }, done: string): never {
  return redirect(`/app/students/${id}?tab=campus${r.ok ? `&ok=${encodeURIComponent(done)}` : `&error=${encodeURIComponent(r.message ?? 'Could not save')}`}`);
}
async function saveStay(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId'));
  const r = await api(`/v1/students/${id}/stay`, { method: 'PUT', collegeId: String(f.get('college')), body: { residence: String(f.get('residence')), hostelBlock: String(f.get('hostelBlock') ?? '') || undefined, roomNo: String(f.get('roomNo') ?? '') || undefined } });
  campusBack(id, r, 'Stay saved.');
}
async function saveTravel(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId'));
  const r = await api<{ overCapacity: boolean; riders: number; capacity: number | null }>(`/v1/students/${id}/travel`, { method: 'PUT', collegeId: String(f.get('college')), body: { transport: String(f.get('transport')), busRoute: String(f.get('busRoute') ?? '') || undefined, busStop: String(f.get('busStop') ?? '') || undefined } });
  campusBack(id, r, r.data?.overCapacity ? `Travel saved. This bus now has ${r.data.riders} riders on ${r.data.capacity} seats.` : 'Travel saved.');
}

async function saveDetails(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId')); const v = (k: string) => String(f.get(k) ?? '').trim();
  const body: Record<string, string> = {};
  for (const [field, key] of [['fullName', 'fullName'], ['phone', 'phone'], ['email', 'email'], ['dob', 'dob'], ['gender', 'gender'], ['fatherName', 'fatherName'], ['motherName', 'motherName'], ['parentPhone', 'parentPhone']] as const) if (v(key)) body[field] = v(key);
  const r = await api(`/v1/students/${id}/details`, { method: 'PUT', collegeId: String(f.get('college')), body });
  redirect(`/app/students/${id}${r.ok ? '?ok=Details updated.' : `?error=${encodeURIComponent(r.message ?? 'Could not update the details')}`}`);
}

async function saveStatus(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId'));
  const r = await api<{ freedBed: boolean; freedSeat: boolean }>(`/v1/students/${id}/status`, { method: 'POST', collegeId: String(f.get('college')), body: { status: String(f.get('status')), note: String(f.get('note') ?? '').trim() || undefined } });
  const extra = r.data?.freedBed || r.data?.freedSeat ? ' Their hostel bed and bus seat were freed.' : '';
  redirect(`/app/students/${id}${r.ok ? `?ok=${encodeURIComponent(`Status updated.${extra}`)}` : `?error=${encodeURIComponent(r.message ?? 'Could not change the status')}`}`);
}

async function saveRollNo(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId'));
  const r = await api(`/v1/students/${id}/roll-no`, { method: 'PUT', collegeId: String(f.get('college')), body: { rollNo: String(f.get('rollNo') ?? '') } });
  redirect(`/app/students/${id}${r.ok ? '' : `?error=${encodeURIComponent(r.message ?? 'Could not save the roll number')}`}`);
}

async function grantLogin(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId'));
  const r = await api(`/v1/students/${id}/login`, { method: 'POST', collegeId: String(f.get('college')) });
  redirect(`/app/students/${id}${r.ok ? '' : `?error=${encodeURIComponent(r.message ?? 'Could not create the login')}`}`);
}

const TABS = [['overview', 'Profile'], ['academics', 'Academics'], ['fees', 'Fees'], ['attendance', 'Attendance'], ['campus', 'Stay and travel'], ['performance', 'Capabilio performance'], ['portfolio', 'Portfolio'], ['remarks', 'Remarks'], ['idcard', 'ID card']] as const;

async function addRemark(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId'));
  const r = await api(`/v1/students/${id}/remarks`, { method: 'POST', collegeId: String(f.get('college')), body: { category: String(f.get('category')), sentiment: String(f.get('sentiment')), body: String(f.get('body') ?? '').trim() } });
  redirect(`/app/students/${id}?tab=remarks${r.ok ? '' : `&error=${encodeURIComponent(r.message ?? 'Could not save the remark')}`}`);
}
async function addPortfolio(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId'));
  const val = (k: string) => String(f.get(k) ?? '').trim() || undefined;
  const r = await api(`/v1/students/${id}/portfolio`, { method: 'POST', collegeId: String(f.get('college')), body: { kind: String(f.get('kind')), title: val('title'), detail: val('detail'), url: val('url'), issuer: val('issuer'), occurredOn: val('occurredOn') } });
  redirect(`/app/students/${id}?tab=portfolio${r.ok ? '' : `&error=${encodeURIComponent(r.message ?? 'Could not save')}`}`);
}
async function removePortfolio(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId'));
  await api(`/v1/students/${id}/portfolio/${String(f.get('itemId'))}`, { method: 'DELETE', collegeId: String(f.get('college')) });
  redirect(`/app/students/${id}?tab=portfolio`);
}
async function uploadPhoto(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('studentId')); const file = f.get('file');
  if (!(file instanceof File) || file.size === 0) redirect(`/app/students/${id}?error=${encodeURIComponent('Choose a photo first')}`);
  const out = new FormData(); out.set('entityType', 'student'); out.set('entityId', id); out.set('typeCode', 'profile_photo'); out.set('file', file, file.name);
  const r = await apiUpload('/v1/documents/upload', out, String(f.get('college')));
  redirect(`/app/students/${id}${r.ok ? '' : `?error=${encodeURIComponent(r.message ?? 'Upload failed')}`}`);
}

const chip = (kind: string) => <em className={`pill pill-${kind}`}>{kind.replace('_', ' ')}</em>;

export default async function StudentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; yearId?: string; error?: string; ok?: string }> }) {
  const { id } = await params; const q = await searchParams;
  const college = await getCollege();
  if (!college) notFound();
  const c = college.collegeId; const access = await getAccess(c);
  const res = await api<Profile>(`/v1/students/${id}`, { collegeId: c });
  if (res.status === 404 || res.status === 400) notFound();
  if (!res.data) return <div className="page"><p className="notice notice-error" role="alert">{res.message ?? 'Could not load this student.'}</p></div>;
  const s = res.data;
  const tab = TABS.some(([k]) => k === q.tab) && (q.tab !== 'fees' || access.has('fees.read')) ? (q.tab as string) : 'overview';

  // the header snapshot is the same on every tab
  const [acad, att, fees, perf] = await Promise.all([
    api<Academics>(`/v1/students/${id}/academics${tab === 'academics' && q.yearId ? `?yearId=${q.yearId}` : ''}`, { collegeId: c }),
    api<Attendance>(`/v1/students/${id}/attendance`, { collegeId: c }),
    access.has('fees.read') ? api<Fees>(`/v1/students/${id}/fees`, { collegeId: c }) : Promise.resolve(null),
    api<Perf | null>(`/v1/students/${id}/performance`, { collegeId: c }),
  ]);
  const a = acad.data; const hidden = <><input type="hidden" name="college" value={c} /><input type="hidden" name="studentId" value={id} /></>;

  return (
    <div className="page wide-page profile">
      <p className="page-crumb"><Link href="/app/students/list">All students</Link> / {s.admission_no}</p>
      {q.error && <p className="notice notice-error" role="alert">{q.error}</p>}
      {q.ok && <p className="notice" role="status">{q.ok}</p>}

      <header className="phead">
        <div className="phead-photo">
          <Avatar name={s.full_name} photoDocumentId={s.photo_document_id} size={112} />
          {access.has('documents.upload') && (
            <form action={uploadPhoto} className="photo-form">{hidden}
              <label className="sr-only" htmlFor="photo-file">Choose a profile photo</label>
              <input id="photo-file" name="file" type="file" accept="image/jpeg,image/png" required />
              <button className="btn small ghost" type="submit">{s.photo_document_id ? 'Change photo' : 'Add photo'}</button>
            </form>
          )}
        </div>
        <div className="phead-main">
          <h1>{s.full_name}</h1>
          <p className="phead-sub">{s.roll_no ? `Roll ${s.roll_no} · ` : ''}{s.admission_no} · {s.degree_name ?? s.program_name} {s.stream ? `· ${s.stream}` : ''} · Year {s.year_of_study} of {s.duration_years}, semester {s.current_semester} {chip(s.status)}</p>
          <dl className="phead-contact">
            <div><dt>Student mobile</dt><dd>{dash(s.student_phone)}</dd></div>
            <div><dt>Parent mobile</dt><dd>{dash(s.parent_phone)}</dd></div>
            <div><dt>Father</dt><dd>{dash(s.father_name)}</dd></div>
            <div><dt>Mother</dt><dd>{dash(s.mother_name)}</dd></div>
          </dl>
        </div>
        <ul className="phead-stats">
          <li><b>{a?.cgpa ?? '-'}</b><span>CGPA</span></li>
          <li className={a && a.backlogs.length ? 'bad' : ''}><b>{a ? a.backlogs.length : '-'}</b><span>Backlogs</span></li>
          <li className={att.data?.short ? 'bad' : ''}><b>{att.data?.overall === null || att.data?.overall === undefined ? '-' : `${att.data.overall}%`}</b><span>Attendance</span></li>
          {fees?.data && <li className={fees.data.summary.overdue > 0 ? 'bad' : ''}><b>{inr(fees.data.summary.outstanding)}</b><span>Fees outstanding</span></li>}
          {perf.data && <li><b>{perf.data.overall_score}</b><span>Capabilio score</span></li>}
        </ul>
      </header>

      <nav className="ptabs" aria-label="Student profile sections">
        {TABS.filter(([k]) => k !== 'fees' || access.has('fees.read')).map(([k, label]) => (
          <Link key={k} href={`/app/students/${id}${k === 'overview' ? '' : `?tab=${k}`}`} className={k === tab ? 'active' : undefined} aria-current={k === tab ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>

      {tab === 'overview' && (
        <div className="panels">
          <section className="panel"><h2>Personal details</h2>
            <dl className="kv">
              <div><dt>Full name</dt><dd>{s.full_name}</dd></div><div><dt>Admission number</dt><dd>{s.admission_no}</dd></div>
              <div><dt>Roll number</dt><dd>{s.roll_no ?? 'Not issued yet'}</dd></div>
              <div><dt>Father’s name</dt><dd>{dash(s.father_name)}</dd></div><div><dt>Mother’s name</dt><dd>{dash(s.mother_name)}</dd></div>
              <div><dt>Student contact</dt><dd>{dash(s.student_phone)}</dd></div><div><dt>Parent contact</dt><dd>{dash(s.parent_phone)}</dd></div>
              <div><dt>Email</dt><dd className="kv-long">{dash(s.email)}</dd></div><div><dt>Date of birth</dt><dd>{date(s.dob)}</dd></div>
              <div><dt>Gender</dt><dd>{dash(s.gender)}</dd></div><div><dt>Joined</dt><dd>{s.year_label}</dd></div>
              <div><dt>Degree and stream</dt><dd>{s.degree_name ?? '-'} · {s.stream ?? s.program_name}</dd></div><div><dt>Current year</dt><dd>Year {s.year_of_study} of {s.duration_years} (semester {s.current_semester})</dd></div>
            </dl>
            {access.has('students.manage') && (
              <details className="page-note"><summary>Correct this student’s details</summary>
                <form action={saveDetails} className="inline-form">{hidden}
                  <label>Full name<input name="fullName" defaultValue={s.full_name} maxLength={160} /></label>
                  <label>Mobile<input name="phone" defaultValue={s.student_phone ?? ''} inputMode="tel" maxLength={20} /></label>
                  <label>Email<input name="email" type="email" defaultValue={s.email ?? ''} /></label>
                  <label>Date of birth<input name="dob" type="date" defaultValue={s.dob ?? ''} /></label>
                  <label>Gender<select name="gender" defaultValue={s.gender ?? ''}><option value="">Not stated</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></label>
                  <label>Father’s name<input name="fatherName" defaultValue={s.father_name ?? ''} maxLength={160} /></label>
                  <label>Mother’s name<input name="motherName" defaultValue={s.mother_name ?? ''} maxLength={160} /></label>
                  <label>Parent mobile<input name="parentPhone" defaultValue={s.parent_phone ?? ''} inputMode="tel" maxLength={20} /></label>
                  <button className="btn small" type="submit">Save corrections</button>
                </form>
                <small>Only fields you change are updated. A student who already has a login keeps their email.</small>
              </details>
            )}
            {access.has('students.manage') && (
              <form action={saveStatus} className="page-note">{hidden}
                <label>Status <select name="status" defaultValue={s.status}><option value="active">Studying now</option><option value="graduated">Graduated</option><option value="withdrawn">Withdrawn (left the college)</option><option value="suspended">Suspended</option></select></label>{' '}
                <label>Note <input name="note" maxLength={300} placeholder="Optional" /></label>{' '}
                <button className="btn small ghost" type="submit">Update status</button>
                <small> Graduating or withdrawing keeps the record, stops their login and frees their bed and bus seat. They stop counting as students of the college; search finds them any time.</small>
              </form>
            )}
            {access.has('students.roll_no') && (
              <form action={saveRollNo} className="page-note">{hidden}
                <label>Roll number <input name="rollNo" defaultValue={s.roll_no ?? ''} maxLength={30} autoCapitalize="characters" placeholder="Not issued yet" /></label>{' '}
                <button className="btn small ghost" type="submit">Save roll number</button> <small>Updates everywhere: lists, search, the student’s own login and the ID card.</small>
              </form>
            )}
            {access.has('platform.members_write') && (s.has_login
              ? <p className="page-note">Student login: created. They sign in with <strong>{s.email}</strong>.</p>
              : <form action={grantLogin} className="page-note">{hidden}<button className="btn small ghost" type="submit">Give this student a login</button> <small>Uses the email taken at admission ({dash(s.email)}).</small></form>)}
            {s.application_id && <p className="page-note"><Link href={`/app/admissions/${s.application_id}`}>View the admission application</Link></p>}
          </section>
          <section className="panel"><h2>History</h2>
            <ol className="timeline">{s.timeline.map((t, i) => <li key={i}><strong>{t.kind}</strong><span>{date(t.created_at)}{t.actor ? ` · ${t.actor}` : ''}</span>{t.note && <em>{t.note}</em>}</li>)}</ol>
          </section>
        </div>
      )}

      {tab === 'academics' && (!a ? <p className="notice notice-error" role="alert">{acad.message}</p> : (
        <>
          <Tiles items={[{ label: 'CGPA', value: a.cgpa ?? '-', hint: `${a.credits_earned} of ${a.credits_registered} credits earned` }, { label: 'Backlogs', value: a.backlogs.length, hint: a.backlogs.length ? 'Courses still to clear' : 'None' }, { label: 'Semesters completed', value: a.semesters.length === 0 && !q.yearId ? 0 : a.years.length ? 'See below' : 0 }]} />
          {a.backlogs.length > 0 && (
            <section className="panel" style={{ marginTop: '1rem' }}><h2>Backlogs</h2>
              <table className="table"><thead><tr><th>Course</th><th>Semester</th><th>Year</th><th>Result</th></tr></thead>
                <tbody>{a.backlogs.map((b) => <tr key={`${b.course_code}${b.semester}`}><td>{b.course_code} · {b.title}</td><td>{b.semester}</td><td>{b.year_label}</td><td>{chip(b.status)}</td></tr>)}</tbody></table>
            </section>
          )}
          <form method="get" className="filters" style={{ marginTop: '1.25rem' }}>
            <input type="hidden" name="tab" value="academics" />
            <label>Academic year<select name="yearId" defaultValue={q.yearId ?? ''}><option value="">All years</option>{a.years.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</select></label>
            <button className="btn small" type="submit">Show</button>
          </form>
          {a.ongoing && (
            <section className="panel"><h2>Semester {a.ongoing.semester} · {a.ongoing.year_label} <small>· in progress, first mid-term only</small></h2>
              <ResultTable courses={a.ongoing.courses} />
            </section>
          )}
          {a.semesters.length === 0 && !a.ongoing && <p className="notice" role="status">No results recorded yet{q.yearId ? ' for that year' : ''}.</p>}
          {[...a.semesters].reverse().map((b) => (
            <section className="panel" key={b.semester} style={{ marginTop: '1rem' }}>
              <h2>Semester {b.semester} · {b.year_label} <small>· SGPA {b.sgpa} · {b.credits_earned} of {b.credits_registered} credits · {chip(b.result)}</small></h2>
              <ResultTable courses={b.courses} />
            </section>
          ))}
        </>
      ))}

      {tab === 'fees' && fees?.data && (
        <>
          <Tiles items={[{ label: 'Total fees', value: inr(fees.data.summary.total_due) }, { label: 'Paid', value: inr(fees.data.summary.total_paid) }, { label: 'Outstanding', value: inr(fees.data.summary.outstanding) },
            { label: 'Overdue', value: inr(fees.data.summary.overdue), hint: 'Past the due date' }, { label: 'Fines and dues', value: inr(fees.data.summary.fines_outstanding) }]} />
          <div className="panels">
            <section className="panel panel-wide"><h2>By type</h2>
              <table className="table"><thead><tr><th>Fee</th><th>Total</th><th>Paid</th><th>Outstanding</th></tr></thead>
                <tbody>{fees.data.byType.map((t) => <tr key={t.fee_type}><td style={{ textTransform: 'capitalize' }}>{t.fee_type === 'fine' ? 'Fines and dues' : t.fee_type}</td><td>{inr(t.due)}</td><td>{inr(t.paid)}</td><td>{t.outstanding > 0 ? <strong>{inr(t.outstanding)}</strong> : '-'}</td></tr>)}</tbody></table>
            </section>
            <section className="panel panel-wide"><h2>Every fee, newest first</h2>
              <TableSearch target="student-fees" placeholder="Find a fee" />
              <div className="table-wrap" id="student-fees" style={{ border: 0 }}><table className="table">
                <thead><tr><th>Year</th><th>Fee</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Outstanding</th><th>Receipt</th><th>Status</th></tr></thead>
                <tbody>{fees.data.items.map((f) => (
                  <tr key={f.id}><td>{f.academic_year}</td><td>{f.description}</td><td>{date(f.due_on)}</td><td>{inr(f.amount_due)}</td><td>{f.amount_paid ? `${inr(f.amount_paid)} · ${date(f.paid_on)}` : '-'}</td><td>{f.outstanding > 0 ? inr(f.outstanding) : '-'}</td><td>{dash(f.receipt_no)}</td>
                    <td>{f.overdue ? chip('overdue') : chip(f.status)}</td></tr>
                ))}</tbody></table></div>
            </section>
          </div>
        </>
      )}

      {tab === 'attendance' && (!att.data ? <p className="notice notice-error" role="alert">{att.message}</p> : (
        <>
          <Tiles items={[{ label: 'Overall attendance', value: att.data.overall === null ? '-' : `${att.data.overall}%`, hint: att.data.short ? `Below the ${att.data.minimum}% minimum` : `Minimum is ${att.data.minimum}%` }, { label: 'Classes attended', value: att.data.attended }, { label: 'Classes held', value: att.data.held }]} />
          <section className="panel" style={{ marginTop: '1rem' }}><h2>By course, this semester</h2>
            <BarList max={100} empty="No attendance recorded yet." rows={att.data.courses.map((x) => ({ label: `${x.course_code} · ${x.title}`, value: x.percent, note: `% (${x.attended}/${x.held})${x.short ? ' short' : ''}` }))} />
          </section>
        </>
      ))}

      {tab === 'campus' && <CampusTab id={id} collegeId={c} canSeeFees={access.has('fees.read')} canStay={access.has('hostel.manage')} canTravel={access.has('transport.manage')} />}

      {tab === 'performance' && (!perf.data ? <p className="notice" role="status">No Capabilio performance data for this student yet.</p> : (
        <>
          {perf.data.source === 'sample' && <p className="notice" role="status"><strong>Sample data.</strong> These figures are placeholders. They will be replaced when the Capabilio portal is connected.</p>}
          <Tiles items={[{ label: 'Overall score', value: perf.data.overall_score, hint: `Top ${100 - perf.data.college_percentile}% of the college` }, { label: 'Arena rating', value: perf.data.arena_rating }, { label: 'Challenges solved', value: perf.data.challenges_solved }, { label: 'Current streak', value: `${perf.data.streak_days} days` }]} />
          <div className="panels">
            <section className="panel"><h2>Skills</h2><BarList max={100} rows={[{ label: 'Aptitude', value: perf.data.aptitude }, { label: 'Coding', value: perf.data.coding }, { label: 'Communication', value: perf.data.communication }, { label: 'Domain skills', value: perf.data.domain_skills }, { label: 'Problem solving', value: perf.data.problem_solving }]} /></section>
            <section className="panel"><h2>Last six months</h2><BarList max={100} rows={perf.data.trend.map((v, i) => ({ label: `${6 - i} month${6 - i === 1 ? '' : 's'} ago`.replace('1 months', '1 month').replace('0 months ago', 'Now'), value: v }))} /></section>
          </div>
        </>
      ))}

      {tab === 'portfolio' && <PortfolioTab id={id} collegeId={c} canWrite={access.has('students.remark')} add={addPortfolio} remove={removePortfolio} />}
      {tab === 'idcard' && <IdCardTab s={s} collegeName={college.collegeName} />}
      {tab === 'remarks' && <RemarksTab id={id} collegeId={c} canWrite={access.has('students.remark')} action={addRemark} />}
    </div>
  );
}

function ResultTable({ courses }: { courses: Course[] }) {
  return (
    <div className="table-wrap" style={{ border: 0 }}><table className="table results">
      <thead><tr><th>Course</th><th>Credits</th><th>Mid-1<small>/25</small></th><th>Mid-2<small>/25</small></th><th>Lab internal<small>/30</small></th><th>Internal<small>/30</small></th><th>External<small>/70</small></th><th>Total<small>/100</small></th><th>Grade</th><th>Result</th></tr></thead>
      <tbody>{courses.map((c) => (
        <tr key={c.course_code}><td>{c.course_code} · {c.title}</td><td>{c.credits}</td><td>{dash(c.mid1)}</td><td>{dash(c.mid2)}</td><td>{dash(c.lab_internal)}</td><td>{dash(c.internal_total)}</td><td>{dash(c.external_marks)}</td><td>{dash(c.total_marks)}</td><td><strong>{dash(c.grade)}</strong></td><td>{chip(c.status)}</td></tr>
      ))}</tbody></table></div>
  );
}

async function CampusTab({ id, collegeId, canSeeFees, canStay, canTravel }: { id: string; collegeId: string; canSeeFees: boolean; canStay: boolean; canTravel: boolean }) {
  const [r, opts] = await Promise.all([api<Campus>(`/v1/students/${id}/campus`, { collegeId }), canStay || canTravel ? api<CampusOptions>('/v1/campus/options', { collegeId }) : Promise.resolve(null)]);
  if (!r.data) return <p className="notice notice-error" role="alert">{r.message}</p>;
  const d = r.data;
  const hostel = d.residence === 'hostel'; const bus = d.transport === 'college_bus';
  return (
    <>
      <div className="stay-grid">
        <section className="stay-card">
          <h3>Where they stay</h3>
          <p className="stay-main">{hostel ? 'Hostel resident' : d.residence === 'day_scholar' ? 'Day scholar' : 'Not recorded'}</p>
          <p className="stay-sub">{hostel ? `Block ${d.hostel_block}, room ${d.room_no}` : d.residence === 'day_scholar' ? 'Lives at home and comes to college daily' : 'No residence details on file'}</p>
        </section>
        <section className="stay-card">
          <h3>How they get to college</h3>
          <p className="stay-main">{hostel ? 'Walks from hostel' : bus ? 'College bus' : d.transport === 'own_vehicle' ? 'Own vehicle' : 'Not recorded'}</p>
          <p className="stay-sub">{bus ? `${d.bus_route} · stop ${d.bus_stop}` : hostel ? 'No transport needed' : d.transport === 'own_vehicle' ? 'No bus fee applies' : 'No transport details on file'}</p>
        </section>
        {canSeeFees && (
          <section className="stay-card stay-dues">
            <h3>Campus and travel dues</h3>
            <p className="stay-main">{inr(d.total_outstanding)}</p>
            <p className="stay-sub">Hostel, mess and bus fees</p>
          </section>
        )}
      </div>
      {opts?.data && (canStay || canTravel) && <StayTravelForms college={collegeId} studentId={id} now={d} options={opts.data} canStay={canStay} canTravel={canTravel} saveStay={saveStay} saveTravel={saveTravel} />}
      {canSeeFees ? (
        <section className="panel" style={{ marginTop: '1rem' }}><h2>{hostel ? 'Hostel and mess dues' : bus ? 'Bus fee dues' : 'Dues'}</h2>
          {d.dues.length === 0 ? <p className="empty">{hostel || bus ? 'No hostel, mess or bus fee is outstanding.' : 'This student has no hostel or bus fees.'}</p> : (
            <table className="table"><thead><tr><th>Fee</th><th>Due date</th><th>Outstanding</th><th /></tr></thead>
              <tbody>{d.dues.map((x, i) => <tr key={i}><td>{x.description}</td><td>{date(x.due_on)}</td><td><strong>{inr(x.outstanding)}</strong></td><td>{x.overdue ? chip('overdue') : chip('due')}</td></tr>)}</tbody></table>
          )}
        </section>
      ) : <p className="notice" role="status">Fee dues are visible to the accounts office.</p>}
    </>
  );
}

async function RemarksTab({ id, collegeId, canWrite, action }: { id: string; collegeId: string; canWrite: boolean; action: (f: FormData) => Promise<void> }) {
  const r = await api<Remark[]>(`/v1/students/${id}/remarks`, { collegeId });
  return (
    <>
      {canWrite && (
        <form action={action} className="remark-form">
          <input type="hidden" name="college" value={collegeId} /><input type="hidden" name="studentId" value={id} />
          <label>About<select name="category" defaultValue="academic"><option value="academic">Academics</option><option value="discipline">Discipline</option><option value="physical">Physical activity</option><option value="achievement">Achievement</option><option value="general">General</option></select></label>
          <label>Tone<select name="sentiment" defaultValue="neutral"><option value="positive">Positive</option><option value="neutral">Neutral</option><option value="concern">Concern</option></select></label>
          <label className="grow">Remark<textarea name="body" rows={3} required minLength={3} maxLength={1000} placeholder="What should the next teacher know?" /></label>
          <button className="btn small" type="submit">Add remark</button>
        </form>
      )}
      {!r.data ? <p className="notice notice-error" role="alert">{r.message}</p> : r.data.length === 0 ? <p className="notice" role="status">No remarks yet.</p> : (
        <ul className="remarks">{r.data.map((x) => (
          <li key={x.id} className={`remark remark-${x.sentiment}`}>
            <p>{x.body}</p>
            <span>{chip(x.category)} {chip(x.sentiment)} <b>{x.author ?? 'Staff'}</b> · {ROLE_LABEL[x.author_role] ?? x.author_role} · {date(x.created_at)}</span>
          </li>
        ))}</ul>
      )}
      {!canWrite && <p className="page-note">Only teachers, heads of department, the physical activity coordinator and administrators can add remarks.</p>}
    </>
  );
}

const KINDS = [['skill', 'Skills'], ['project', 'Projects'], ['achievement', 'Achievements'], ['credential', 'Credentials']] as const;
interface PItem { id: string; kind: string; title: string; detail: string | null; url: string | null; issuer: string | null; occurred_on: string | null }

async function PortfolioTab({ id, collegeId, canWrite, add, remove }: { id: string; collegeId: string; canWrite: boolean; add: (f: FormData) => Promise<void>; remove: (f: FormData) => Promise<void> }) {
  const r = await api<PItem[]>(`/v1/students/${id}/portfolio`, { collegeId });
  if (!r.data) return <p className="notice notice-error" role="alert">{r.message}</p>;
  const items = r.data;
  return (
    <>
      {canWrite && (
        <form action={add} className="remark-form">
          <input type="hidden" name="college" value={collegeId} /><input type="hidden" name="studentId" value={id} />
          <label>Type<select name="kind" defaultValue="project">{KINDS.map(([k, l]) => <option key={k} value={k}>{l.replace(/s$/, '')}</option>)}</select></label>
          <label className="grow">Title<input name="title" required minLength={2} maxLength={120} placeholder="e.g. Smart attendance app, Python, AWS Cloud Practitioner" /></label>
          <label>Issuer or organisation<input name="issuer" maxLength={120} /></label>
          <label>Date<input name="occurredOn" type="date" /></label>
          <label className="grow">Link<input name="url" type="url" placeholder="https://" /></label>
          <label className="grow">Details<textarea name="detail" rows={2} maxLength={1000} /></label>
          <button className="btn small" type="submit">Add to portfolio</button>
        </form>
      )}
      {items.length === 0 && <p className="notice" role="status">Nothing in this portfolio yet.</p>}
      {KINDS.map(([k, label]) => {
        const rows = items.filter((i) => i.kind === k);
        if (rows.length === 0) return null;
        return (
          <section key={k}>
            <h2 className="section-title">{label}</h2>
            <ul className="remarks">{rows.map((i) => (
              <li key={i.id} className="remark">
                <p><strong>{i.url ? <a href={i.url} target="_blank" rel="noopener noreferrer">{i.title}</a> : i.title}</strong>{i.detail ? ` — ${i.detail}` : ''}</p>
                <span>{[i.issuer, i.occurred_on ? date(i.occurred_on) : null].filter(Boolean).join(' · ')}</span>
                {canWrite && (
                  <form action={remove}><input type="hidden" name="college" value={collegeId} /><input type="hidden" name="studentId" value={id} /><input type="hidden" name="itemId" value={i.id} /><button className="link" type="submit">Remove</button></form>
                )}
              </li>
            ))}</ul>
          </section>
        );
      })}
    </>
  );
}

/** The student's digital ID card. It lives in the profile, so it is always the current record: change a program or photo and the card follows. */
async function IdCardTab({ s, collegeName }: { s: Profile; collegeName: string }) {
  const qr = await QRCode.toDataURL(`CAPABILIO|${collegeName}|${s.admission_no}`, { margin: 1, width: 240, color: { dark: '#0c1020', light: '#ffffff' } });
  const validTill = (Number.parseInt(s.year_label.slice(0, 4), 10) || new Date().getFullYear()) + s.duration_years;
  return (
    <div className="idc-wrap">
      <article className="idc" aria-label={`Digital ID card of ${s.full_name}`}>
        <header><span className="idc-dot" aria-hidden="true" />{collegeName}<small>Student identity card</small></header>
        <div className="idc-photo"><Avatar name={s.full_name} photoDocumentId={s.photo_document_id} size={132} /></div>
        <h2>{s.full_name}</h2>
        <p className="idc-no">{s.roll_no ? `Roll ${s.roll_no} · ` : ''}{s.admission_no}</p>
        <dl>
          <div><dt>Program</dt><dd>{s.degree_name ? `${s.degree_name} ${s.stream ?? ''}` : s.program_name}</dd></div>
          <div><dt>Year</dt><dd>{s.year_of_study} of {s.duration_years}</dd></div>
          <div><dt>Batch</dt><dd>{s.year_label}</dd></div>
          <div><dt>Valid till</dt><dd>{validTill}</dd></div>
        </dl>
        <footer><img src={qr} width={112} height={112} alt={`QR code for ${s.admission_no}`} /><span>Scan to check this card. Report a lost card to the college office.</span></footer>
      </article>
      <aside className="idc-side"><h3 className="gt">Digital ID card</h3><p className="gmeta">This card is generated from the student's record. Print it on card stock or show it on a phone. It is always current: if the program, year or photo changes, so does the card.</p><PrintButton label="Print ID card" /></aside>
    </div>
  );
}
