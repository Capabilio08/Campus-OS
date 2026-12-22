import { campusQueryParams } from "@/lib/campus/db";
import { attendanceCompliance, capabilioPerformance, classesOf, todayOf } from "@/lib/campus/teaching";
import { istToday } from "@/lib/campus/teaching-time";
import { ActionForm } from "./ActionForm";
import { reviewMarksAction } from "@/app/org/campus/faculty/[id]/teach-actions";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const CARD = "rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5";
const when = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : null);
type Tone = "good" | "warn" | "none";
const TONE: Record<Tone, string> = { good: "bg-[#e1f3e7] text-[#1f6b3a]", warn: "bg-[#fff0e4] text-[#9a4a00]", none: "bg-[#f1efe9] text-[var(--m-muted)]" };
const SHEET_LABEL: Record<string, string> = { none: "Not started", draft: "Draft", submitted: "Waiting for review", approved: "Approved", returned: "Returned" };

function Row({ label, tone, status, detail }: { label: string; tone: Tone; status: string; detail: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--m-rule)] py-3 last:border-0">
      <span className="min-w-0 flex-1"><b className="text-[14px]">{label}</b><br /><small className="text-[12.5px] text-[var(--m-muted)]">{detail}</small></span>
      <span className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${TONE[tone]}`}>{status}</span>
    </li>
  );
}

/** What a teacher is actually doing, for the college office: duties and whether they are being done. Personal profile and social life are not shown. */
export async function StaffActivity({ collegeId, staffId, staffRowId }: { collegeId: string; staffId: string; staffRowId: string }) {
  const [classes, att, today, snap, [proj], [mat]] = await Promise.all([
    classesOf(collegeId, staffId), attendanceCompliance(collegeId, staffId), todayOf(collegeId, staffId, istToday()), capabilioPerformance(collegeId, staffRowId),
    q<{ n: number; last: Date | null; ungraded: number }>("select count(*)::int n, max(p.created_at) last, (select count(*)::int from teach.submissions s join teach.projects pp on pp.id=s.project_id where pp.college_id=$1 and pp.created_by=$2 and s.graded_at is null) ungraded from teach.projects p where p.college_id=$1 and p.created_by=$2", [collegeId, staffId]),
    q<{ n: number; last: Date | null }>("select count(*)::int n, max(created_at) last from teach.materials where college_id=$1 and created_by=$2", [collegeId, staffId]),
  ]);
  const sheets = await q<{ offering_id: string; code: string; title: string; label: string; status: string | null; marked: number; total: number; scheduled: number; note: string | null }>(
    `select o.id offering_id, c.code, c.title, pr.name || ' · Sem ' || s.semester || ' ' || s.name label, ms.status, ms.note,
            (select count(*)::int from acad.section_students x join exam.course_results r on r.student_id=x.student_id and r.course_id=o.course_id and r.academic_year_id=s.academic_year_id where x.section_id=o.section_id and r.internal_total is not null) marked,
            (select count(*)::int from acad.section_students x where x.section_id=o.section_id) total,
            (select count(*)::int from exam.schedule e where e.course_id=o.course_id and e.program_id=s.program_id and e.semester=s.semester and e.exam_type in ('mid_1','mid_2','lab_internal')) scheduled
       from acad.offerings o join acad.courses c on c.id=o.course_id join acad.sections s on s.id=o.section_id join acad.programs pr on pr.id=s.program_id left join exam.mark_sheets ms on ms.offering_id=o.id
      where o.college_id=$1 and o.faculty_id=$2 order by c.code`, [collegeId, staffId]);

  const subjects = new Set(classes.map((c) => c.code)).size;
  const todayClasses = today.filter((t) => t.kind === "class" || t.kind === "covering");
  const attPct = att.scheduled ? Math.round((100 * att.taken) / att.scheduled) : null;
  const marksDue = sheets.filter((s) => s.scheduled > 0 && (s.status ?? "none") === "none").length;

  return (
    <section className={CARD}>
      <h2 className="font-lp-display text-[17px] font-bold">Duties at a glance</h2>
      <p className="text-[12.5px] text-[var(--m-muted)]">What this member has been assigned and whether it is being done.</p>
      <ul className="mt-2">
        <Row label="Subjects assigned" tone={subjects ? "good" : "warn"} status={subjects ? `${subjects} subject${subjects === 1 ? "" : "s"}` : "None assigned"} detail={subjects ? `${classes.length} class${classes.length === 1 ? "" : "es"}, ${classes.reduce((a, c) => a + c.students, 0)} students` : "The head of department has not assigned a subject."} />
        <Row label="Teaching classes" tone={todayClasses.length ? "good" : "none"} status={todayClasses.length ? `${todayClasses.length} today` : "None today"} detail={todayClasses.length ? todayClasses.map((t) => t.code).filter(Boolean).join(", ") : "No class on today's timetable."} />
        <Row label="Taking attendance" tone={attPct == null ? "none" : attPct >= 90 ? "good" : "warn"} status={attPct == null ? "Nothing scheduled" : `${attPct}% taken`} detail={att.scheduled ? `${att.taken} of ${att.scheduled} classes in the last 14 days` : "No classes in the last 14 days."} />
        <Row label="Capabilio performance" tone={snap?.overall_score != null ? "good" : "none"} status={snap?.overall_score != null ? `Score ${snap.overall_score}` : "No data"} detail={snap?.student_feedback != null ? `Student feedback ${snap.student_feedback}` : "Appears once the member uses Capabilio."} />
        <Row label="Projects assigned" tone={proj.n ? "good" : "warn"} status={proj.n ? `${proj.n} assigned` : "None yet"} detail={proj.n ? `Last on ${when(proj.last)}${proj.ungraded ? ` · ${proj.ungraded} hand-in${proj.ungraded === 1 ? "" : "s"} not graded` : ""}` : "No project given to any class."} />
        <Row label="Materials shared" tone={mat.n ? "good" : "warn"} status={mat.n ? `${mat.n} shared` : "None yet"} detail={mat.n ? `Last on ${when(mat.last)}` : "No notes or links shared with any class."} />
        <Row label="Internal marks" tone={sheets.length === 0 ? "none" : marksDue ? "warn" : "good"} status={sheets.length === 0 ? "No courses" : marksDue ? `${marksDue} not started` : "Under way"} detail="Per course below." />
      </ul>
      {sheets.length > 0 && (
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-[13.5px]"><thead><tr className="text-[12px] text-[var(--m-muted)]"><th className="py-2">Course</th><th>Marks entered</th><th>Sheet</th><th /></tr></thead>
          <tbody>{sheets.map((s) => { const st = s.status ?? "none"; return (
            <tr key={s.offering_id} className="border-t border-[var(--m-rule)] align-top"><td className="py-2"><b>{s.code}</b> {s.title}<br /><small className="text-[var(--m-muted)]">{s.label}</small></td>
              <td>{s.scheduled === 0 ? <small className="text-[var(--m-muted)]">No exam scheduled</small> : `${s.marked} of ${s.total}`}</td>
              <td><span className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${TONE[st === "approved" ? "good" : st === "none" ? "none" : "warn"]}`}>{SHEET_LABEL[st]}</span></td>
              <td>{st === "submitted" && (
                <ActionForm action={reviewMarksAction} className="flex flex-wrap gap-2"><input type="hidden" name="staffId" value={staffRowId} /><input type="hidden" name="offeringId" value={s.offering_id} /><input name="note" className="o-input !w-40" placeholder="Note (to return)" maxLength={300} />
                  <button type="submit" name="do" value="approve" className="o-btn">Approve</button><button type="submit" name="do" value="return" className="o-btn o-btn-ghost">Return</button></ActionForm>)}</td></tr>); })}</tbody></table></div>)}
    </section>
  );
}
