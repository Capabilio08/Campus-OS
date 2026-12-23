import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '../../../../lib/api';
import { groupByDegree, programLabel, type Program, type Year } from '../../../../lib/admissions';
import { getCollege } from '../../../../lib/context';

async function create(formData: FormData): Promise<void> {
  'use server';
  const collegeId = String(formData.get('college'));
  const text = (k: string) => String(formData.get(k) ?? '').trim() || undefined;
  const res = await api<{ id: string }>('/v1/admissions/applications', {
    method: 'POST', collegeId,
    body: {
      academicYearId: text('academicYearId'), programId: text('programId'), applicantName: text('applicantName'),
      phone: text('phone'), email: text('email'), dob: text('dob'), gender: text('gender'),
      rollNo: text('rollNo'), fatherName: text('fatherName'), motherName: text('motherName'), parentPhone: text('parentPhone'),
    },
  });
  if (res.ok && res.data) redirect(`/app/admissions/${res.data.id}`);
  redirect(`/app/admissions/new?error=${encodeURIComponent(res.message ?? 'Could not save the application')}`);
}

export default async function NewApplication({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const college = await getCollege();
  if (!college) redirect('/app/admissions');
  const [programs, years] = await Promise.all([
    api<Program[]>('/v1/academics/programs', { collegeId: college.collegeId }),
    api<Year[]>('/v1/academics/years', { collegeId: college.collegeId }),
  ]);
  return (
    <div className="page">
      <p className="page-crumb"><Link href="/app/admissions/applications">Applications</Link> / New application</p>
      <h1>New application</h1>
      <p className="page-lede">Enter an applicant at the counter. The phone number is stored encrypted.</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <form action={create} className="auth-form grid-form">
        <input type="hidden" name="college" value={college.collegeId} />
        <label>Academic year
          <select name="academicYearId" required defaultValue="">
            <option value="" disabled>Choose</option>
            {years.data?.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
          </select>
        </label>
        <label>Stream / branch
          <select name="programId" required defaultValue="">
            <option value="" disabled>Choose</option>
            {groupByDegree(programs.data ?? []).map(([degree, list]) => (
              <optgroup key={degree} label={degree}>
                {list.map((p) => <option key={p.id} value={p.id}>{programLabel(p)}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label>Applicant’s full name<input name="applicantName" required maxLength={160} /></label>
        <label>Mobile number<input name="phone" inputMode="tel" required placeholder="98765 43210" /></label>
        <label>Email<input name="email" type="email" /></label>
        <label>Date of birth<input name="dob" type="date" /></label>
        <label>Gender
          <select name="gender" defaultValue=""><option value="">Not stated</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select>
        </label>
        <label>Roll number <small>(optional)</small><input name="rollNo" maxLength={30} autoCapitalize="characters" placeholder="Add later if not issued yet" /></label>
        <label>Father’s name<input name="fatherName" required maxLength={160} /></label>
        <label>Mother’s name<input name="motherName" required maxLength={160} /></label>
        <label>Parent contact number<input name="parentPhone" inputMode="tel" required placeholder="Father’s or mother’s mobile" /></label>
        <button className="btn" type="submit">Save application</button>
      </form>
    </div>
  );
}
