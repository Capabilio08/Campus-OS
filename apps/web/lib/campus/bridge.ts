import "server-only";
import { campusCollegeId, campusQueryParams } from "./db";

/**
 * Mirrors a student's Launchpad Accept ("applied") or Decline ("rejected") response back into
 * Campus OS ERP (`placement.applications`) so the TPO sees interested students and their profiles automatically.
 * Safe no-op when the college has no ERP link or no matching student/drive record exists.
 */
export async function mirrorStudentResponseToErp({
  institutionId,
  studentEmail,
  company,
  role,
  status,
}: {
  institutionId: string;
  studentEmail: string | null | undefined;
  company: string;
  role: string;
  status: "applied" | "rejected";
}): Promise<void> {
  if (!studentEmail) return;
  try {
    const collegeId = await campusCollegeId(institutionId);
    if (!collegeId) return;

    const [student] = await campusQueryParams<{ id: string }>(
      `select id from sis.students where college_id=$1 and lower(email)=lower($2) limit 1`,
      [collegeId, studentEmail]
    );
    if (!student) return;

    const [drive] = await campusQueryParams<{ id: string }>(
      `select d.id
         from placement.drives d
         join placement.companies co on co.id=d.company_id
        where d.college_id=$1
          and lower(co.name)=lower($2)
          and lower(d.role)=lower($3)
        order by d.drive_on desc nulls last
        limit 1`,
      [collegeId, company, role]
    );
    if (!drive) return;

    await campusQueryParams(
      `insert into placement.applications (college_id, drive_id, student_id, status, updated_at)
       values ($1, $2, $3, $4, now())
       on conflict (drive_id, student_id) do update
         set status = case when placement.applications.status = 'offered' then 'offered' else excluded.status end,
             updated_at = now()`,
      [collegeId, drive.id, student.id, status]
    );
  } catch {
    // Non-fatal bridge: the student's Launchpad decision is already saved in public.applications.
  }
}
