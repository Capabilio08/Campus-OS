import Link from 'next/link';
import { NoAccess, Unavailable } from '../../../components/insights';
import { api } from '../../../lib/api';
import { getCollege } from '../../../lib/context';
import { getScope } from '../../../lib/access';

interface Data {
  counts: { departments: number; programs: number; courses: number; sections: number; offerings: number; periodsScheduled: number };
  unscheduled: { section: string; course: string; faculty: string; required: number; scheduled: number }[];
  sections: { label: string; students: number }[];
}

export default async function AcademicsDashboard() {
  const college = await getCollege();
  if (!college) return <Unavailable title="Academic management" message="No college is linked to your account." />;
  if ((await getScope(college.collegeId)).scoped) return <MyTeaching collegeId={college.collegeId} />;
  const res = await api<Data>('/v1/academics/insights', { collegeId: college.collegeId });
  if (res.status === 403) return <NoAccess title="Academic management" />;
  if (!res.data) return <Unavailable title="Academic management" message={res.message} />;
  const d = res.data;
  const areas = [
    { href: '/app/academics/programs', title: 'Programs and streams', note: 'Degrees, branches and who is in them', n: d.counts.programs, unit: 'streams', hue: '#5b6dff' },
    { href: '/app/academics/courses', title: 'Courses', note: 'The catalogue every curriculum draws from', n: d.counts.courses, unit: 'courses', hue: '#19b394' },
    { href: '/app/academics/curriculum', title: 'Curriculum', note: 'Upload a regulation for a stream, semester by semester', n: d.counts.programs, unit: 'streams to plan', hue: '#f5a524' },
    { href: '/app/academics/classes', title: 'Classes', note: 'Sections, their students and teachers', n: d.counts.sections, unit: 'sections', hue: '#e0457b' },
    { href: '/app/academics/timetable', title: 'Timetable', note: 'Weekly periods without clashes', n: d.counts.periodsScheduled, unit: 'periods placed', hue: '#8a6cff' },
  ];
  return (
    <div className="page wide-page">
      <h1>Academic management</h1>
      <p className="page-lede">Set up what is taught, to whom, and when. Start with programs, then the curriculum, then classes and the timetable.</p>

      <div className="gcards wide">
        {areas.map((a) => (
          <Link key={a.href} href={a.href} className="gcard" style={{ '--h': a.hue } as React.CSSProperties}>
            <span className="stack">
              <span className="gt">{a.title}</span>
              <span className="gnum">{a.n.toLocaleString('en-IN')}</span>
              <span className="gmeta">{a.unit}</span>
              <span className="gmeta">{a.note}</span>
            </span>
          </Link>
        ))}
      </div>

      <h2 className="gsection">Classes that still need periods <small>{d.unscheduled.length === 0 ? 'all clear' : `${d.unscheduled.length} to go`}</small></h2>
      {d.unscheduled.length === 0 ? <p className="notice" role="status">Every class has all its weekly periods scheduled.</p> : (
        <div className="gcards wide">
          {d.unscheduled.map((u, i) => (
            <div key={i} className="gcard" style={{ '--h': '#f5a524' } as React.CSSProperties}>
              <span className="stack">
                <span className="gt">{u.course}</span>
                <span className="gmeta">{u.section} · {u.faculty}</span>
                <span className="chips"><span className="chip tint">{u.scheduled} of {u.required} periods</span></span>
              </span>
            </div>
          ))}
        </div>
      )}

      <h2 className="gsection">Students per section</h2>
      {d.sections.length === 0 ? <p className="notice" role="status">No sections yet. Create one in Classes.</p> : (
        <div className="gcards">
          {d.sections.map((s) => (
            <div key={s.label} className="gcard"><span className="stack"><span className="gmeta">{s.label}</span><span className="gnum">{s.students}</span></span></div>
          ))}
        </div>
      )}
    </div>
  );
}

interface Section { id: string; program_code: string; year_label: string; semester: number; name: string; students: number; offerings: number }

/** For teachers and heads of department: only the classes they teach, not the whole college. */
async function MyTeaching({ collegeId }: { collegeId: string }) {
  const r = await api<Section[]>('/v1/academics/sections', { collegeId });
  const sections = r.data ?? [];
  const streams = [...new Set(sections.map((s) => s.program_code))];
  return (
    <div className="page wide-page">
      <h1>My teaching</h1>
      <p className="page-lede">The classes you teach{streams.length ? `, across ${streams.length === 1 ? 'one stream' : `${streams.length} streams`} (${streams.join(', ')})` : ''}. Open a class for its students, timetable and attendance.</p>
      {sections.length === 0 ? <p className="notice" role="status">No class is assigned to you yet. Your head of department assigns classes.</p> : (
        <div className="gcards wide">
          {sections.map((s) => (
            <div key={s.id} className="gcard" style={{ '--h': '#4361ee' } as React.CSSProperties}>
              <span className="stack"><span className="gcode">{s.program_code} · {s.year_label}</span><span className="gt">Semester {s.semester} · Section {s.name}</span><span className="gmeta">{s.students} students · {s.offerings} courses</span>
                <span className="chips" style={{ marginTop: '.4rem' }}><Link className="btn small" href={`/app/academics/classes/${s.id}`}>Open class</Link><Link className="btn small ghost" href={`/app/academics/timetable?sectionId=${s.id}`}>Timetable</Link></span></span>
            </div>))}
        </div>
      )}
    </div>
  );
}
