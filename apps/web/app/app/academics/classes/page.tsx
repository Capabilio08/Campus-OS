import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '../../../../lib/api';
import type { Program, Year } from '../../../../lib/academics';
import { getCollege } from '../../../../lib/context';
import { TableSearch } from '../../../../components/TableSearch';

interface Section { id: string; program_code: string; year_label: string; semester: number; name: string; students: number; offerings: number }

async function create(f: FormData): Promise<void> {
  'use server';
  const r = await api<{ id: string }>('/v1/academics/sections', { method: 'POST', collegeId: String(f.get('college')), body: {
    programId: String(f.get('programId')), academicYearId: String(f.get('academicYearId')), semester: Number(f.get('semester')), name: String(f.get('name')).trim() } });
  if (r.ok && r.data) redirect(`/app/academics/classes/${r.data.id}`);
  redirect(`/app/academics/classes?error=${encodeURIComponent(r.message ?? 'Could not create the section')}`);
}

export default async function Classes({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const college = await getCollege();
  if (!college) redirect('/app/academics');
  const [sections, programs, years] = await Promise.all([
    api<Section[]>('/v1/academics/sections', { collegeId: college.collegeId }),
    api<Program[]>('/v1/academics/programs', { collegeId: college.collegeId }),
    api<Year[]>('/v1/academics/years', { collegeId: college.collegeId }),
  ]);
  return (
    <div className="page wide-page">
      <h1>Classes</h1>
      <p className="page-lede">A section is one class group, such as CSE semester 3, Section A. Open one to put students in it and give it courses and teachers.</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}

      <details className="gcard gform">
        <summary>Create a section</summary>
        <div className="gbody"><form action={create}>
          <input type="hidden" name="college" value={college.collegeId} />
          <label>Program<select name="programId" required defaultValue=""><option value="" disabled>Choose</option>{programs.data?.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
          <label>Academic year<select name="academicYearId" required defaultValue=""><option value="" disabled>Choose</option>{years.data?.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</select></label>
          <label>Semester<input name="semester" type="number" min={1} max={12} defaultValue={1} required /></label>
          <label>Section<input name="name" placeholder="A" maxLength={20} required /></label>
          <button className="btn small" type="submit">Create</button>
        </form></div>
      </details>

      {!sections.ok ? <p className="notice notice-error" role="alert">{sections.message}</p> : sections.data?.length === 0 ? <p className="notice" role="status">No sections yet. Create the first above.</p> : (
        <>
        <TableSearch target="classes-grid" />
        <div className="gcards wide" id="classes-grid" data-grid>
          {sections.data?.map((s) => (
            <div key={s.id} className="gcard" style={{ '--h': '#e0457b' } as React.CSSProperties}>
              <span className="stack">
                <span className="gcode">{s.program_code} · semester {s.semester}</span>
                <span className="gt">Section {s.name}</span>
                <span className="chips"><span className="chip tint">{s.year_label}</span><span className="chip">{s.students} students</span><span className="chip">{s.offerings} courses</span></span>
                <span className="chips" style={{ marginTop: '.5rem' }}>
                  <Link className="btn small" href={`/app/academics/classes/${s.id}`}>Open</Link>
                  <Link className="btn small ghost" href={`/app/academics/timetable?sectionId=${s.id}`}>Timetable</Link>
                </span>
              </span>
            </div>
          ))}
        </div>
        </>
      )}
    </div>
  );
}
