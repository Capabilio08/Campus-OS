import { campusQueryParams } from "@/lib/campus/db";
import { istToday } from "@/lib/campus/teaching-time";
import { StaffAttendanceBoard, type StaffAttItem } from "./StaffAttendanceBoard";
import { ClassesScreen, OverviewScreen, ProgrammesScreen, ShortageScreen, StaffBanner, type AttParams } from "./AttendanceScreens";

/** The Attendance hub: overview, class day board, staff roster, shortage and programmes. */
export async function AttendanceView({ collegeId, view, sp, canEdit }: { collegeId: string; view: string; sp: AttParams; canEdit: boolean }) {
  const departments = await campusQueryParams<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", [collegeId]);
  if (view === "timetable") return <ClassesScreen collegeId={collegeId} sp={sp} departments={departments} />;
  if (view === "shortage") return <ShortageScreen collegeId={collegeId} sp={sp} />;
  if (view === "programs") return <ProgrammesScreen collegeId={collegeId} dept={/^[0-9a-f-]{36}$/i.test(sp.dept ?? "") ? sp.dept! : null} departments={departments} />;
  if (view === "staff") {
    const [latest] = await campusQueryParams<{ day: string | null }>("select max(day)::text as day from hr.staff_attendance where college_id=$1", [collegeId]);
    const day = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : latest?.day ?? istToday();
    const raw = await campusQueryParams<{ id: string; full_name: string; employee_no: string | null; designation: string | null; department: string | null; status: string | null; check_in_at: Date | null; check_out_at: Date | null; note: string | null }>(
      `select h.id, u.full_name, h.employee_no, h.designation, d.name department, a.status, a.check_in_at, a.check_out_at, a.note from hr.staff h join platform.users u on u.id=h.user_id left join acad.departments d on d.id=h.department_id
         left join hr.staff_attendance a on a.staff_id=h.id and a.day=$2::date where h.college_id=$1 and h.status<>'resigned' order by u.full_name limit 600`, [collegeId, day]);
    const rows: StaffAttItem[] = raw.map((r) => ({ staffId: r.id, fullName: r.full_name, employeeNo: r.employee_no, designation: r.designation, department: r.department, status: r.status, checkInAt: r.check_in_at ? new Date(r.check_in_at).toISOString() : null, checkOutAt: r.check_out_at ? new Date(r.check_out_at).toISOString() : null, note: r.note }));
    return <div className="flex flex-col gap-5"><StaffBanner total={rows.length} present={rows.filter((r) => r.status === "present").length} /><StaffAttendanceBoard day={day} rows={rows} canEdit={canEdit} /></div>;
  }
  return <OverviewScreen collegeId={collegeId} />;
}
