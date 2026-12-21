import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Avatar } from '../../../../../components/Avatar';
import { BarList, Tiles } from '../../../../../components/insights';
import { api, apiUpload } from '../../../../../lib/api';
import { getAccess } from '../../../../../lib/access';
import { getCollege } from '../../../../../lib/context';
import {
  WEEKDAYS, statusClass, statusLabel,
  type CollegePerformance, type FacultyPerformance, type FacultyProfile, type StaffAttendance, type Teaching,
} from '../../../../../lib/faculty';
import { dash, date } from '../../../../../lib/format';

const TABS = [['overview', 'Profile'], ['subjects', 'Subjects'], ['workload', 'Workload'], ['timetable', 'Timetable'], ['attendance', 'Attendance'], ['capabilio', 'Capabilio performance'], ['college', 'College performance']] as const;

async function uploadPhoto(f: FormData): Promise<void> {
  'use server';
  const id = String(f.get('staffId')); const file = f.get('file');
  if (!(file instanceof File) || file.size === 0) redirect(`/app/hr/faculty/${id}?error=${encodeURIComponent('Choose a photo first')}`);
  const out = new FormData(); out.set('entityType', 'staff'); out.set('entityId', id); out.set('typeCode', 'profile_photo'); out.set('file', file, file.name);
  const r = await apiUpload('/v1/documents/upload', out, String(f.get('college')));
  redirect(`/app/hr/faculty/${id}${r.ok ? '' : `?error=${encodeURIComponent(r.message ?? 'Upload failed')}`}`);
}

const hours = (h: number) => `${h} h`;
const pct = (v: number | null) => (v === null ? '-' : `${v}%`);

export default async function FacultyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; error?: string }> }) {
  const { id } = await params; const q = await searchParams;
  const college = await getCollege();
  if (!college) notFound();
  const c = college.collegeId; const access = await getAccess(c);
  const res = await api<FacultyProfile>(`/v1/hr/faculty/${id}`, { collegeId: c });
  if (res.status === 404 || res.status === 400) notFound();
  if (!res.data) return <div className="page"><p className="notice notice-error" role="alert">{res.status === 403 ? 'Your role cannot view faculty records.' : res.message ?? 'Could not load this faculty member.'}</p></div>;
  const f = res.data;
  const tab = TABS.some(([k]) => k === q.tab) ? (q.tab as string) : 'overview';

  const [teach, att, perf, college_perf] = await Promise.all([
    api<Teaching>(`/v1/hr/faculty/${id}/teaching`, { collegeId: c }),
    api<StaffAttendance>(`/v1/hr/faculty/${id}/attendance`, { collegeId: c }),
    api<FacultyPerformance | null>(`/v1/hr/faculty/${id}/performance`, { collegeId: c }),
    tab === 'college' ? api<CollegePerformance>(`/v1/hr/faculty/${id}/college-performance`, { collegeId: c }) : Promise.resolve(null),
  ]);
  const t = teach.data; const a = att.data;
  const about = (await api<{ publications: { id: string; title: string; kind: string; url: string | null; venue: string | null; year: number | null }[]; profile: { headline: string | null; bio: string | null; expertise: string[]; experience_years: number | null; office_room: string | null; office_hours: string | null; capabilio_url: string | null }; completeness: { percent: number } }>(`/v1/hr/staff/${id}/profile`, { collegeId: c })).data;

  return (
    <div className="page wide-page profile">
      <p className="page-crumb"><Link href="/app/hr">Faculty management</Link> / {f.department_id ? <Link href={`/app/hr/department/${f.department_id}`}>{f.department_name}</Link> : 'Faculty'} / {f.employee_no}</p>
      {q.error && <p className="notice notice-error" role="alert">{q.error}</p>}

      <header className="phead">
        <div className="phead-photo">
          <Avatar name={f.full_name} photoDocumentId={f.photo_document_id} size={112} />
          {access.has('documents.upload') && (
            <form action={uploadPhoto} className="photo-form">
              <input type="hidden" name="college" value={c} /><input type="hidden" name="staffId" value={id} />
              <label className="sr-only" htmlFor="photo-file">Choose a profile photo</label>
              <input id="photo-file" name="file" type="file" accept="image/jpeg,image/png" required />
              <button className="btn small ghost" type="submit">{f.photo_document_id ? 'Change photo' : 'Add photo'}</button>
            </form>
          )}
        </div>
        <div className="phead-main">
          <h1>{f.full_name}</h1>
          {access.has('platform.members_write') && <p className="page-note"><Link className="btn small ghost" href={`/app/members/${f.user_id}`}>Edit details and roles</Link> <Link className="btn small ghost" href={`/app/members/${f.user_id}#left-h`}>Remove from college</Link></p>}
          <p className="phead-sub">{f.designation} · {f.department_name ?? 'Administration'} <em className={statusClass(f.today)}>{statusLabel(f.today)} today</em></p>
          <dl className="phead-contact">
            <div><dt>Employee ID</dt><dd>{f.employee_no}</dd></div>
            <div><dt>Contact number</dt><dd>{dash(f.phone)}</dd></div>
            <div><dt>Contact email</dt><dd className="kv-long">{f.email}</dd></div>
            <div><dt>Qualification</dt><dd>{dash(f.qualification)}</dd></div>
          </dl>
        </div>
        <ul className="phead-stats">
          <li><b>{t ? t.subjects.length : '-'}</b><span>Subjects</span></li>
          <li><b>{t ? hours(t.workload.weekly_hours) : '-'}</b><span>Teaching per week</span></li>
          <li className={a?.summary.attendance_percent !== null && a?.summary.attendance_percent !== undefined && a.summary.attendance_percent < 85 ? 'bad' : ''}><b>{pct(a?.summary.attendance_percent ?? null)}</b><span>Attendance, 30 days</span></li>
          {perf.data && <li><b>{perf.data.overall_score}</b><span>Capabilio score</span></li>}
        </ul>
      </header>
      <section className="gcard me-about" style={{ '--h': '#ff5701', margin: '1rem 0' } as React.CSSProperties} aria-label="About">
        <h2 className="gt">About {f.full_name.split(' ')[0]}</h2>
        {about && (about.profile.bio || about.profile.headline) ? (
          <>
            {about.profile.headline && <p style={{ fontStyle: 'italic' }}>{about.profile.headline}</p>}
            {about.profile.bio && <p>{about.profile.bio}</p>}
            {about.profile.expertise.length > 0 && <div className="chips">{about.profile.expertise.map((x) => <span key={x} className="chip tint">{x}</span>)}</div>}
            <p className="gmeta">{[about.profile.experience_years !== null ? `${about.profile.experience_years} years of experience` : null, about.profile.office_room ? `Office ${about.profile.office_room}` : null, about.profile.office_hours ? `Office hours: ${about.profile.office_hours}` : null].filter(Boolean).join(' · ')}</p>
            {about.profile.capabilio_url && <a className="link" href={about.profile.capabilio_url} target="_blank" rel="noopener noreferrer">Capabilio profile</a>}
          </>
        ) : null}
        {about && about.publications.length > 0 && (
          <div><h3 className="gt" style={{ fontSize: '.95rem', marginTop: '.5rem' }}>Papers, research and thesis</h3>
            <ul className="pubs">{about.publications.map((x) => <li key={x.id}><span><b>{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> : x.title}</b><small>{[x.kind, x.venue, x.year].filter(Boolean).join(' · ')}</small></span></li>)}</ul></div>
        )}
        {!(about && (about.profile.bio || about.profile.headline || about.publications.length)) && <p className="gmeta">{f.full_name.split(' ')[0]} has not filled in their profile yet. Staff edit their own profile from the link beside Sign out.</p>}
      </section>

      <nav className="ptabs" aria-label="Faculty profile sections">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/app/hr/faculty/${id}${k === 'overview' ? '' : `?tab=${k}`}`} className={k === tab ? 'active' : undefined} aria-current={k === tab ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>

      {tab === 'overview' && (
        <section className="panel"><h2>Personal details</h2>
          <dl className="kv">
            <div><dt>Name</dt><dd>{f.full_name}</dd></div><div><dt>Employee ID</dt><dd>{f.employee_no}</dd></div>
            <div><dt>Contact number</dt><dd>{dash(f.phone)}</dd></div><div><dt>Contact email</dt><dd className="kv-long">{f.email}</dd></div>
            <div><dt>Designation</dt><dd>{f.designation}</dd></div><div><dt>Department</dt><dd>{dash(f.department_name)}</dd></div>
            <div><dt>Qualification</dt><dd>{dash(f.qualification)}</dd></div><div><dt>Joined the college</dt><dd>{date(f.joined_on)}</dd></div>
          </dl>
        </section>
      )}

      {tab === 'subjects' && (!t ? <p className="notice notice-error" role="alert">{teach.message}</p> : t.subjects.length === 0 ? <p className="notice" role="status">No subjects are assigned to this faculty member yet.</p> : (
        <section className="panel"><h2>Subjects assigned</h2>
          <div className="table-wrap" style={{ border: 0 }}><table className="table">
            <thead><tr><th>Course</th><th>Type</th><th>Credits</th><th>Class</th><th>Students</th><th>Periods a week</th></tr></thead>
            <tbody>{t.subjects.map((s) => (
              <tr key={s.offering_id}><td>{s.course_code} · {s.title}</td><td style={{ textTransform: 'capitalize' }}>{s.course_type}</td><td>{s.credits}</td><td>{s.program_code} · semester {s.semester} · section {s.section}</td><td>{s.students}</td><td>{s.periods_per_week}</td></tr>
            ))}</tbody></table></div>
        </section>
      ))}

      {tab === 'workload' && (!t ? <p className="notice notice-error" role="alert">{teach.message}</p> : (
        <>
          <Tiles items={[{ label: 'Teaching hours a week', value: hours(t.workload.weekly_hours) }, { label: 'Average on a teaching day', value: hours(t.workload.average_daily_hours) }, { label: 'Busiest day', value: hours(t.workload.busiest_day_hours) }, { label: 'Classes a week', value: t.slots.length }]} />
          <div className="panels">
            <section className="panel"><h2>Teaching hours by day</h2>
              <BarList max={Math.max(6, t.workload.busiest_day_hours)} rows={t.workload.days.map((d) => ({ label: WEEKDAYS[d.weekday - 1]!, value: d.hours, note: 'h' }))} />
            </section>
            <section className="panel"><h2>Day by day</h2>
              <table className="table"><thead><tr><th>Day</th><th>Classes</th><th>Teaching</th><th>Free</th></tr></thead>
                <tbody>{t.workload.days.map((d) => <tr key={d.weekday}><td>{WEEKDAYS[d.weekday - 1]}</td><td>{d.classes}</td><td>{hours(d.hours)}</td><td>{hours(d.free_hours)}</td></tr>)}</tbody></table>
            </section>
          </div>
        </>
      ))}

      {tab === 'timetable' && (!t ? <p className="notice notice-error" role="alert">{teach.message}</p> : (
        <>
          <section className="panel"><h2>Weekly schedule</h2>
            {t.slots.length === 0 ? <p className="empty">No classes are scheduled for this faculty member.</p> : (
              <div className="table-wrap" style={{ border: 0 }}><table className="table tt">
                <thead><tr><th>Period</th>{WEEKDAYS.map((d, i) => <th key={d} className={t.today_weekday === i + 1 ? 'tt-today' : undefined}>{d.slice(0, 3)}</th>)}</tr></thead>
                <tbody>{t.periods.map((p) => (
                  <tr key={p.period}>
                    <th scope="row">{p.label}<small>{p.starts}–{p.ends}</small></th>
                    {WEEKDAYS.map((d, i) => {
                      const s = t.slots.find((x) => x.weekday === i + 1 && x.period === p.period);
                      return <td key={d} className={`${s ? 'tt-busy' : 'tt-free'}${t.today_weekday === i + 1 ? ' tt-today' : ''}`}>
                        {s ? <><b>{s.course_code}</b><span>{s.program_code} {s.section}{s.room ? ` · ${s.room}` : ''}</span></> : 'Free'}
                      </td>;
                    })}
                  </tr>
                ))}</tbody></table></div>
            )}
          </section>
          <div className="panels">
            <section className="panel"><h2>Free hours</h2>
              <table className="table"><thead><tr><th>Day</th><th>Free periods</th><th>Free hours</th></tr></thead>
                <tbody>{t.workload.days.map((d) => <tr key={d.weekday}><td>{WEEKDAYS[d.weekday - 1]}</td><td>{d.free_periods}</td><td>{hours(d.free_hours)}</td></tr>)}</tbody></table>
            </section>
            <section className="panel"><h2>Class substitutions, last 30 days</h2>
              {t.covers.length === 0 ? <p className="empty">No substitutions in the last 30 days.</p> : (
                <ul className="recent">{t.covers.map((c, i) => (
                  <li key={i}>
                    <strong>{c.direction === 'covering' ? `Took ${c.other}’s class` : `${c.other} took this class`}</strong>
                    <span>{date(c.on_date)} · period {c.period} · {c.course_code}, section {c.section}{c.reason ? ` · ${c.reason}` : ''}</span>
                  </li>
                ))}</ul>
              )}
            </section>
          </div>
        </>
      ))}

      {tab === 'attendance' && (!a ? <p className="notice notice-error" role="alert">{att.message}</p> : (
        <>
          <Tiles items={[{ label: 'Attendance, last 30 days', value: pct(a.summary.attendance_percent), hint: 'Approved leave is not counted against attendance' }, { label: 'Days present', value: a.summary.present + a.summary.half_day, hint: a.summary.half_day ? `${a.summary.half_day} half days` : undefined }, { label: 'Days on leave', value: a.summary.on_leave }, { label: 'Days absent', value: a.summary.absent }]} />
          <section className="panel" style={{ marginTop: '1rem' }}><h2>Day by day</h2>
            {a.days.length === 0 ? <p className="empty">No attendance recorded in the last 30 days.</p> : (
              <ul className="daygrid">{a.days.map((d) => (
                <li key={d.day} className={statusClass(d.status)} title={d.note ?? undefined}>
                  <b>{new Date(`${d.day}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</b>
                  <span>{new Date(`${d.day}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                  <small>{statusLabel(d.status)}</small>
                </li>
              ))}</ul>
            )}
          </section>
        </>
      ))}

      {tab === 'capabilio' && (!perf.data ? <p className="notice" role="status">No Capabilio performance data for this faculty member yet.</p> : (
        <>
          {perf.data.source === 'sample' && <p className="notice" role="status"><strong>Sample data.</strong> These figures are placeholders. They will be replaced when the Capabilio portal is connected.</p>}
          <Tiles items={[{ label: 'Overall score', value: perf.data.overall_score }, { label: 'Student feedback', value: `${perf.data.student_feedback} / 5` }, { label: 'Courses published', value: perf.data.courses_published }, { label: 'Sessions conducted', value: perf.data.sessions_conducted }]} />
          <div className="panels">
            <section className="panel"><h2>Strengths</h2><BarList max={100} rows={[{ label: 'Teaching quality', value: perf.data.teaching_quality }, { label: 'Mentoring', value: perf.data.mentoring }, { label: 'Research output', value: perf.data.research_output }, { label: 'Innovation', value: perf.data.innovation }]} /></section>
            <section className="panel"><h2>Last six months</h2><BarList max={100} rows={perf.data.trend.map((v, i) => ({ label: i === perf.data!.trend.length - 1 ? 'Now' : `${perf.data!.trend.length - 1 - i} month${perf.data!.trend.length - 1 - i === 1 ? '' : 's'} ago`, value: v }))} /></section>
          </div>
        </>
      ))}

      {tab === 'college' && (!college_perf?.data ? <p className="notice notice-error" role="alert">{college_perf?.message ?? 'Could not load this.'}</p> : (
        <>
          <p className="notice" role="status">Worked out from the attendance and mid-exam marks of the students this faculty member teaches this semester.</p>
          <Tiles items={[{ label: 'Students taught', value: college_perf.data.overall.students }, { label: 'Class attendance', value: pct(college_perf.data.overall.attendance_percent), hint: `${college_perf.data.overall.below_75} below 75%` }, { label: 'Mid-1 average', value: pct(college_perf.data.overall.mid1_percent) }, { label: 'Mid-2 average', value: pct(college_perf.data.overall.mid2_percent) }]} />
          <section className="panel" style={{ marginTop: '1rem' }}><h2>By class</h2>
            {college_perf.data.classes.length === 0 ? <p className="empty">No classes yet.</p> : (
              <div className="table-wrap" style={{ border: 0 }}><table className="table">
                <thead><tr><th>Course</th><th>Class</th><th>Students</th><th>Attendance</th><th>Below minimum</th><th>Mid-1</th><th>Mid-2</th></tr></thead>
                <tbody>{college_perf.data.classes.map((x) => (
                  <tr key={`${x.course_code}-${x.section}-${x.program_code}`}><td>{x.course_code} · {x.title}</td><td>{x.program_code} {x.section}</td><td>{x.students}</td><td>{pct(x.attendance_percent)}</td><td>{x.below_75}</td><td>{pct(x.mid1_percent)}</td><td>{pct(x.mid2_percent)}</td></tr>
                ))}</tbody></table></div>
            )}
          </section>
        </>
      ))}
    </div>
  );
}
