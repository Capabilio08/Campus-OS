import { campusQueryParams } from "@/lib/campus/db";
import { HostelComplaintForm } from "./HostelComplaintForm";

/** The hostel complaint box on a hostel student's own page: the form, and how their last complaints stand. */
export async function HostelCorner({ collegeId, studentId, where, forOffice }: { collegeId: string; studentId: string; where: string; forOffice?: boolean }) {
  const rows = await campusQueryParams<{ id: string; category: string; body: string; status: string; at: Date }>("select id, category, body, status, created_at at from hostel.complaints where college_id=$1 and student_id=$2 order by (status='open') desc, created_at desc limit 3", [collegeId, studentId]);
  return <HostelComplaintForm studentId={forOffice ? studentId : undefined} where={where} compact recent={rows.map((r) => ({ id: r.id, category: r.category, body: r.body, status: r.status, at: r.at.toISOString() }))} />;
}
