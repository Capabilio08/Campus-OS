import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { campusQueryParams } from "@/lib/campus/db";
import { requireViewer } from "@/lib/campus/viewer";
import { inScope, scopeParams } from "@/lib/campus/scope";
import { ActionForm } from "@/components/campus/ActionForm";
import { PageHeader, Panel, Pill } from "@/components/org/ui";
import { myRemarkAction } from "../actions";
import "@/components/campus/campus.css";

export const metadata: Metadata = { title: "Student — Campus OS" };

export default async function MyStudent({ params }: { params: Promise<{ id: string }> }) {
  const { collegeId, viewer } = await requireViewer();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [s] = await campusQueryParams<{ full_name: string; roll_no: string | null; admission_no: string; program: string }>(
    `select s.full_name, s.roll_no, s.admission_no, p.name program from sis.students s join acad.programs p on p.id=s.program_id where ${inScope(viewer)} and s.id=$4`, [...scopeParams(collegeId, viewer), id]);
  if (!s) notFound();
  const can = (p: string) => viewer.perms.has(p);
  const [attendance, results, remarks] = await Promise.all([
    can("attendance.read") ? campusQueryParams<{ code: string; title: string; held: number; attended: number }>(
      `select c.code, c.title, sum(a.classes_held)::int held, sum(a.classes_attended)::int attended from att.course_attendance a join acad.courses c on c.id=a.course_id
        where a.college_id=$1 and a.student_id=$2 and ($3::uuid[] is null or a.course_id = any($3::uuid[])) group by 1,2 order by 1`, [collegeId, id, viewer.courses]) : Promise.resolve(null),
    can("exams.read") ? campusQueryParams<{ semester: number; sgpa: string | null; result: string | null }>("select semester, sgpa, result from exam.semester_results where college_id=$1 and student_id=$2 order by semester", [collegeId, id]) : Promise.resolve(null),
    campusQueryParams<{ body: string; sentiment: string | null; author_role: string | null; author_name: string | null; day: string }>("select body, sentiment, author_role, author_name, to_char(created_at,'DD Mon YYYY') as day from sis.student_remarks where college_id=$1 and student_id=$2 and category=$3 order by created_at desc limit 30", [collegeId, id, viewer.remarkCategory]),
  ]);
  return (
    <div className="flex max-w-[900px] flex-col gap-4">
      <Link href="/org/campus/mine" className="self-start font-semibold underline underline-offset-4">← Back to My students</Link>
      <PageHeader title={s.full_name} subtitle={`${s.roll_no ?? s.admission_no} · ${s.program}`} />
      {attendance && <Panel title="Attendance">
        {attendance.length === 0 ? <p className="text-[13px]">No attendance recorded for your courses.</p> : attendance.map((a) => { const pct = a.held ? Math.round((100 * a.attended) / a.held) : 0; return (
          <div key={a.code} className="flex flex-wrap justify-between gap-2 border-b border-[var(--m-rule)] py-2 text-[13.5px] last:border-0"><span>{a.code} · {a.title}</span><span className="flex items-center gap-2">{a.attended} of {a.held}<Pill tone={pct < 75 ? "warn" : "ok"}>{pct}%</Pill></span></div>
        ); })}
      </Panel>}
      {results && <Panel title="Results">
        {results.length === 0 ? <p className="text-[13px]">No results published.</p> : <ul className="flex flex-wrap gap-2">{results.map((r) => <li key={r.semester} className="sd-chip">Sem {r.semester} · SGPA {r.sgpa ?? "—"}</li>)}</ul>}
      </Panel>}
      <Panel title={`${viewer.remarkCategory[0].toUpperCase()}${viewer.remarkCategory.slice(1)} remarks`}>
        {can("students.remark") && <ActionForm action={myRemarkAction} className="mb-4 flex flex-col gap-2">
          <input type="hidden" name="studentId" value={id} />
          <textarea name="body" aria-label="Remark" className="o-input" rows={2} minLength={3} maxLength={1000} required placeholder="Write a remark" />
          <div className="flex flex-wrap gap-2"><select name="sentiment" aria-label="Tone" className="o-input !w-auto" defaultValue="neutral"><option value="positive">Positive</option><option value="neutral">Neutral</option><option value="concern">Concern</option></select><button type="submit" className="o-btn">Add remark</button></div>
        </ActionForm>}
        {remarks.length === 0 ? <p className="text-[13px]">No remarks yet.</p> : <ul className="flex flex-col gap-2">{remarks.map((r, i) => <li key={i} className="text-[13.5px]"><b>{r.author_name ? `${r.author_name}, ${r.author_role}` : r.author_role}</b> · {r.day} · {r.sentiment}<br />{r.body}</li>)}</ul>}
      </Panel>
    </div>
  );
}
