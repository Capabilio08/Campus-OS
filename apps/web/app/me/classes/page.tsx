import { redirect } from "next/navigation";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { signPaths } from "@/lib/pulse/media";
import { createServiceClient } from "@/lib/supabase/service";
import { ActionForm } from "@/components/campus/ActionForm";
import { EmptyState } from "@/components/org/ui";
import { submitProjectAction } from "./actions";

/** A student's classes: the materials their teachers shared and the projects they must hand in. */
export default async function MyClasses() {
  const me = await currentPerson();
  if (me.kind !== "student" || !me.studentId) redirect("/me");
  const sections = campusQueryParams<{ section_id: string }>("select section_id from acad.section_students where college_id=$1 and student_id=$2", [me.collegeId, me.studentId]);
  const [mine, materials, projects] = [await sections,
    await campusQueryParams<{ id: string; title: string; note: string | null; link: string | null; file_path: string | null; file_name: string | null; created_at: Date; teacher: string | null; code: string | null }>(
      `select m.id, m.title, m.note, m.link, m.file_path, m.file_name, m.created_at, (select u.full_name from platform.users u where u.id=m.created_by) teacher, (select c.code from acad.offerings o join acad.courses c on c.id=o.course_id where o.id=m.offering_id) code
         from teach.materials m where m.college_id=$1 and m.section_id in (select section_id from acad.section_students where student_id=$2) order by m.created_at desc limit 40`, [me.collegeId, me.studentId]),
    await campusQueryParams<{ id: string; title: string; brief: string | null; deadline_on: Date | null; closed: boolean; teacher: string | null; code: string | null; link: string | null; note: string | null; grade: string | null; feedback: string | null; submitted: boolean }>(
      `select p.id, p.title, p.brief, p.deadline_on, p.closed, (select u.full_name from platform.users u where u.id=p.created_by) teacher, (select c.code from acad.offerings o join acad.courses c on c.id=o.course_id where o.id=p.offering_id) code,
              s.link, s.note, s.grade::text, s.feedback, (s.project_id is not null) submitted
         from teach.projects p left join teach.submissions s on s.project_id=p.id and s.student_id=$2 where p.college_id=$1 and p.section_id in (select section_id from acad.section_students where student_id=$2) order by p.created_at desc limit 40`, [me.collegeId, me.studentId])];
  const urls = await signPaths(createServiceClient(), materials.map((m) => m.file_path)).catch(() => new Map<string, string>());
  return (
    <div className="flex flex-col gap-5">
      <h1 className="me-h">My classes</h1>
      {mine.length === 0 && <EmptyState title="You are not in a class yet" body="Once the college places you in a class, your teachers’ projects and materials appear here." />}
      <section><h2 className="mb-3 font-lp-display text-[17px] font-bold">Projects</h2>
        {projects.length === 0 ? <p className="text-[13.5px] text-[var(--m-muted)]">No projects assigned.</p> : <div className="flex flex-col gap-3">{projects.map((p) => (
          <article key={p.id} className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-lp-display text-[16px] font-bold">{p.title}</h3><small className="text-[12.5px] text-[var(--m-muted)]">{[p.code, p.teacher, p.deadline_on ? `due ${p.deadline_on.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : null].filter(Boolean).join(" · ")}</small></div>
            {p.brief && <p className="mt-2 text-[14px]">{p.brief}</p>}
            {p.grade != null ? <p className="mt-3 rounded-xl bg-[#dcf3e6] p-3 text-[14px]"><b>Graded {p.grade}/100</b>{p.feedback ? ` · ${p.feedback}` : ""}</p> : p.closed ? <p className="mt-3 text-[13px] text-[var(--m-muted)]">This project is closed.</p> : (
              <ActionForm action={submitProjectAction} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="projectId" value={p.id} />
                <input name="link" defaultValue={p.link ?? ""} className="o-input flex-1" placeholder="Link to your work (GitHub, Drive…)" maxLength={300} /><input name="note" defaultValue={p.note ?? ""} className="o-input flex-1" placeholder="A note for your teacher" maxLength={1000} /><button type="submit" className="o-btn">{p.submitted ? "Update hand-in" : "Hand in"}</button></ActionForm>)}
          </article>))}</div>}
      </section>
      <section><h2 className="mb-3 font-lp-display text-[17px] font-bold">Materials</h2>
        {materials.length === 0 ? <p className="text-[13.5px] text-[var(--m-muted)]">Nothing shared yet.</p> : <ul className="flex flex-col gap-2 rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5">{materials.map((m) => { const href = m.file_path ? urls.get(m.file_path) : m.link; return (
          <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--m-rule)] pb-2 last:border-0 last:pb-0"><span>{href ? <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{m.title}</a> : <b>{m.title}</b>}<small className="block text-[12px] text-[var(--m-muted)]">{[m.code, m.teacher, m.file_name].filter(Boolean).join(" · ")}{m.note ? ` — ${m.note}` : ""}</small></span><small className="text-[12px] text-[var(--m-muted)]">{m.created_at.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></li>); })}</ul>}
      </section>
    </div>
  );
}
