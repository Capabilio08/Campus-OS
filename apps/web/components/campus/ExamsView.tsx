import { campusQueryParams } from "@/lib/campus/db";
import { ScheduleExamPanel } from "./AcademicsEditors";
import { ExamBoard, type BoardParams } from "./ExamBoard";

/** Exams and invigilation: schedule an exam, then click through the month board to see where, who invigilates and who writes. */
export async function ExamsView({ collegeId, sp, canEdit }: { collegeId: string; sp: BoardParams; canEdit: boolean }) {
  const [programs, courses, sections, staff] = canEdit ? await Promise.all([
    campusQueryParams<{ id: string; name: string }>("select id, name from acad.programs where college_id=$1 order by name", [collegeId]),
    campusQueryParams<{ id: string; code: string; title: string }>("select id, code, title from acad.courses where college_id=$1 order by code limit 400", [collegeId]),
    campusQueryParams<{ id: string; program: string; semester: number; name: string }>("select s.id, p.name program, s.semester, s.name from acad.sections s join acad.programs p on p.id=s.program_id where s.college_id=$1 order by p.name, s.semester, s.name", [collegeId]),
    campusQueryParams<{ user_id: string; full_name: string; designation: string | null }>("select u.id user_id, u.full_name, h.designation from hr.staff h join platform.users u on u.id=h.user_id where h.college_id=$1 and h.status<>'resigned' order by u.full_name limit 400", [collegeId]),
  ]) : [[], [], [], []];
  return (
    <div className="flex flex-col gap-5">
      {canEdit && (
        <ScheduleExamPanel
          programs={programs.map((p) => ({ id: p.id, label: p.name }))}
          courses={courses.map((c) => ({ id: c.id, label: `${c.code} — ${c.title}` }))}
          sections={sections.map((s) => ({ id: s.id, label: `${s.program} · Sem ${s.semester} ${s.name}` }))}
          staff={staff.map((st) => ({ id: st.user_id, label: `${st.full_name}${st.designation ? ` (${st.designation})` : ""}` }))}
        />
      )}
      <ExamBoard collegeId={collegeId} base="/org/campus/academics?v=exams" sp={sp} canEdit={canEdit} />
    </div>
  );
}
