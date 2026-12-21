export const STATUS_LABEL: Record<string, string> = { present: 'Present', half_day: 'Half day', on_leave: 'On leave', absent: 'Absent' };
export const statusLabel = (s: string | null) => (s ? STATUS_LABEL[s] ?? s : 'Not marked');
export const statusClass = (s: string | null) => `status status-${s ?? 'unmarked'}`;
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export interface DashboardData { date: string; total: number; present: number; onLeave: number; absent: number; notMarked: number }
export interface DepartmentCard { id: string; code: string; name: string; total: number; present: number; on_leave: number; hod: string | null }
export interface FacultyCard { id: string; full_name: string; employee_no: string; designation: string; department_code: string | null; today: string | null; photo_document_id: string | null }
export interface FacultyProfile { id: string; user_id: string; full_name: string; employee_no: string; email: string; phone: string | null; designation: string; qualification: string | null; joined_on: string | null; department_id: string | null; department_name: string | null; today: string | null; photo_document_id: string | null }
export interface Subject { offering_id: string; course_code: string; title: string; credits: string; course_type: string; section: string; program_code: string; semester: number; students: number; periods_per_week: number }
export interface Period { period: number; label: string; starts: string; ends: string; minutes: number }
export interface Slot { weekday: number; period: number; room: string | null; course_code: string; title: string; section: string; program_code: string }
export interface Cover { on_date: string; period: number; course_code: string; section: string; other: string; direction: 'covering' | 'covered_by'; reason: string | null }
export interface Teaching {
  subjects: Subject[]; periods: Period[]; slots: Slot[]; covers: Cover[]; today_weekday: number;
  workload: { weekly_hours: number; average_daily_hours: number; busiest_day_hours: number; days: { weekday: number; classes: number; hours: number; free_periods: number; free_hours: number }[] };
}
export interface StaffAttendance { summary: { window_days: number; present: number; half_day: number; on_leave: number; absent: number; attendance_percent: number | null }; days: { day: string; status: string; note: string | null }[] }
export interface FacultyPerformance { source: string; overall_score: number; teaching_quality: number; student_feedback: string; mentoring: number; research_output: number; innovation: number; courses_published: number; sessions_conducted: number; trend: number[] }
export interface ClassResult { course_code: string; title: string; section: string; program_code: string; students: number; attendance_percent: number | null; below_75: number; mid1_percent: number | null; mid2_percent: number | null }
export interface CollegePerformance { classes: ClassResult[]; overall: { students: number; attendance_percent: number | null; mid1_percent: number | null; mid2_percent: number | null; below_75: number } }
