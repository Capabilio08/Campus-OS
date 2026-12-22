import Link from "next/link";
import { Paperclip } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { classesOf, classesOnDate } from "@/lib/campus/teaching";
import { istNow, istToday } from "@/lib/campus/teaching-time";
import { scheduledExams } from "@/lib/campus/marks";
import { LAB_MAX, MID_MAX } from "@/lib/campus/marks";
import type { FormState } from "@/lib/campus/auth";
import { EmptyState } from "@/components/org/ui";
import { ActionForm } from "./ActionForm";
import { Field } from "./Form";
import { FilePick } from "./social/FilePick";

type Act = (s: FormState, f: FormData) => Promise<FormState>;
type FormAct = (f: FormData) => Promise<void>;
/** The actions behind the buttons. The teacher's portal and the college's staff profile pass different ones, over the same screens. */
export interface TeachActions { assign: Act; share: Act; grade: Act; marks: Act; mentorProfile: Act; mentorAnswer: FormAct }
export interface WorkspaceWho { collegeId: string; staffId: string; authId: string | null }
const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const CARD = "rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5";
export const SECTIONS = [["classes", "Classes"], ["projects", "Projects"], ["materials", "Materials"], ["marks", "Marks"], ["mentoring", "Mentoring"]] as const;

export function SectionNav({ base, active }: { base: string; active: string }) {
  return <nav aria-label="Classwork" className="flex flex-wrap gap-2">{SECTIONS.map(([k, l]) => <Link key={k} href={`${base}${base.includes("?") ? "&" : "?"}section=${k}`} className={active === k ? "sd-chip on" : "sd-chip"}>{l}</Link>)}</nav>;
}

export async function TeachWorkspace({ who, section, course, actions, base }: { who: WorkspaceWho; section: string; course?: string; actions: TeachActions; base: string }) {
  const classes = await classesOf(who.collegeId, who.staffId);
  const sections = [...new Map(classes.map((c) => [c.sectionId, `${c.label} — ${c.code}`])).entries()];
  const SectionSelect = () => <select name="sectionId" className="o-input" required defaultValue=""><option value="" disabled>Choose a class</option>{sections.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>;
  const none = <EmptyState title="No classes assigned yet" body="Once subjects are assigned, projects, materials and marks can be handled here." />;

  if (section === "classes") {
    const [date, now] = [istToday(), istNow()];
    const mine = (await classesOnDate(who.collegeId, date)).filter((c) => classes.some((k) => k.offeringId === c.offeringId));
    return (
      <div className="flex flex-col gap-4">
        {(mine.length === 0 ? <section className={CARD}><h2 className="font-lp-display text-[16px] font-bold">Today</h2><p className="mt-1 text-[13.5px] text-[var(--m-muted)]">You have no classes on the timetable today.</p></section> : (
          <section className={CARD}><h2 className="mb-3 font-lp-display text-[16px] font-bold">Today's classes</h2>
            <ul className="grid gap-2 sm:grid-cols-2">{mine.map((c) => { const on = c.starts && c.starts <= now && (!c.ends || c.ends >= now); return (
              <li key={`${c.offeringId}-${c.period}`}><Link href={`/me/teach/class/${c.offeringId}?date=${date}&period=${c.period}`} className={`block rounded-xl border p-3 ${c.taken ? "border-[#bfe3cd] bg-[#e8f6ee]" : on ? "border-[#ffc999] bg-[#fff0e4]" : "border-[var(--m-rule)] bg-[#faf9f5]"}`}>
                <span className="flex justify-between text-[12px] font-bold"><span>Period {c.period}{c.starts ? ` · ${c.starts}–${c.ends}` : ""}</span><span>{c.taken ? `Taken ${c.present}/${c.total}` : on ? "Happening now" : "Take attendance"}</span></span>
                <b className="block text-[14px]">{c.code} · {c.title}</b><small className="text-[12px] text-[var(--m-muted)]">{c.label}</small></Link></li>); })}</ul></section>))}
        {classes.length === 0 ? none : (
          <>
            <h2 className="font-lp-display text-[17px] font-bold">My subjects and students</h2>
            <ul className="grid gap-3 sm:grid-cols-2">{classes.map((c, i) => (
              <li key={c.offeringId} className={CARD}>
                <b className="text-[15px]">{c.code} · {c.title}</b><p className="text-[12.5px] text-[var(--m-muted)]">{c.label}</p>
                <p className="mt-3"><b className="font-lp-display text-[28px]">{c.students}</b> <span className="text-[13px] text-[var(--m-muted)]">students</span></p>
                <Link href={`/me/teach/class/${c.offeringId}`} className="o-btn mt-3 inline-block">Open class · attendance</Link>
              </li>))}</ul>
          </>)}
      </div>
    );
  }

  if (section === "projects") {
    const projects = await q<{ id: string; title: string; brief: string | null; deadline_on: Date | null; label: string; total: number }>(
      `select p.id, p.title, p.brief, p.deadline_on, pr.name || ' · Sem ' || s.semester || ' ' || s.name label, (select count(*)::int from acad.section_students x where x.section_id=p.section_id) total
         from teach.projects p join acad.sections s on s.id=p.section_id join acad.programs pr on pr.id=s.program_id where p.college_id=$1 and p.created_by=$2 order by p.created_at desc limit 20`, [who.collegeId, who.staffId]);
    const subs = projects.length ? await q<{ project_id: string; student_id: string; name: string; link: string | null; note: string | null; grade: string | null; feedback: string | null }>(
      "select s.project_id, s.student_id, st.full_name name, s.link, s.note, s.grade::text, s.feedback from teach.submissions s join sis.students st on st.id=s.student_id where s.project_id = any($1::uuid[]) order by s.submitted_at", [projects.map((p) => p.id)]) : [];
    return (
      <div className="flex flex-col gap-4">
        {classes.length === 0 ? none : (
          <section className={CARD}><h2 className="mb-3 font-lp-display text-[16px] font-bold">Assign a project</h2>
            <ActionForm action={actions.assign} className="grid gap-3 sm:grid-cols-2">
              <Field label="Class"><SectionSelect /></Field><Field label="Deadline"><input name="deadline" type="date" className="o-input" /></Field>
              <Field label="Title" wide><input name="title" className="o-input" required maxLength={160} /></Field>
              <Field label="What students should do" wide><textarea name="brief" className="o-input" rows={4} maxLength={2000} /></Field>
              <div><button type="submit" className="o-btn">Assign to the class</button></div>
            </ActionForm></section>
        )}
        <h2 className="font-lp-display text-[17px] font-bold">Assigned projects</h2>
        {projects.length === 0 ? <EmptyState title="No projects yet" body="Projects assigned appear here with what students hand in." /> : projects.map((p) => { const mine = subs.filter((s) => s.project_id === p.id); return (
          <details key={p.id} className={CARD}><summary className="cursor-pointer"><b>{p.title}</b> <span className="text-[13px] text-[var(--m-muted)]">· {p.label}{p.deadline_on ? ` · due ${p.deadline_on.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""} · {mine.length} of {p.total} handed in</span></summary>
            {p.brief && <p className="mt-3 text-[13.5px]">{p.brief}</p>}
            {mine.length === 0 ? <p className="mt-3 text-[13px] text-[var(--m-muted)]">Nothing handed in yet.</p> : mine.map((s) => (
              <div key={s.student_id} className="mt-3 rounded-xl bg-[#faf9f5] p-4"><p className="text-[14px] font-semibold">{s.name}</p>{s.link && <a href={s.link} target="_blank" rel="noopener noreferrer" className="text-[13px] underline">{s.link.replace(/^https?:\/\//, "")}</a>}{s.note && <p className="text-[13px]">{s.note}</p>}
                <ActionForm action={actions.grade} className="mt-2 flex flex-wrap items-center gap-2"><input type="hidden" name="projectId" value={p.id} /><input type="hidden" name="studentId" value={s.student_id} />
                  <input name="grade" type="number" min={0} max={100} step="0.5" defaultValue={s.grade ?? ""} aria-label="Grade out of 100" placeholder="Grade /100" className="o-input !w-28" required /><input name="feedback" defaultValue={s.feedback ?? ""} aria-label="Feedback" placeholder="Feedback" className="o-input flex-1" maxLength={1000} /><button type="submit" className="o-btn o-btn-ghost">{s.grade ? "Update grade" : "Grade"}</button></ActionForm></div>))}
          </details>); })}
      </div>
    );
  }

  if (section === "materials") {
    const materials = await q<{ id: string; title: string; label: string; link: string | null; file_name: string | null; created_at: Date }>(
      `select m.id, m.title, pr.name || ' · Sem ' || s.semester || ' ' || s.name label, m.link, m.file_name, m.created_at from teach.materials m join acad.sections s on s.id=m.section_id join acad.programs pr on pr.id=s.program_id where m.college_id=$1 and m.created_by=$2 order by m.created_at desc limit 30`, [who.collegeId, who.staffId]);
    return (
      <div className="flex flex-col gap-4">
        {classes.length === 0 ? none : (
          <section className={CARD}><h2 className="mb-3 font-lp-display text-[16px] font-bold">Share material with a class</h2>
            <ActionForm action={actions.share} className="grid gap-3 sm:grid-cols-2">
              <Field label="Class"><SectionSelect /></Field><Field label="Title"><input name="title" className="o-input" required maxLength={160} /></Field>
              <Field label="Note (optional)" wide><input name="note" className="o-input" maxLength={600} /></Field>
              <Field label="Link (optional if you attach a file)" wide><input name="link" className="o-input" maxLength={300} /></Field>
              {who.authId ? <FilePick name="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/png,image/jpeg,image/webp" label="Attach a file (up to 4 MB)" icon={<Paperclip size={16} aria-hidden />} /> : <p className="text-[12.5px] text-[var(--m-muted)]">This staff member has no sign-in yet, so only links can be shared.</p>}
              <div className="sm:col-span-2"><button type="submit" className="o-btn">Share with the class</button></div>
            </ActionForm></section>
        )}
        <h2 className="font-lp-display text-[17px] font-bold">Shared so far</h2>
        {materials.length === 0 ? <EmptyState title="No materials shared yet" body="Notes, slides and links shared with classes appear here." /> : (
          <ul className={`${CARD} flex flex-col gap-3`}>{materials.map((m) => <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--m-rule)] pb-3 last:border-0 last:pb-0"><span><b className="text-[14px]">{m.title}</b><br /><small className="text-[12px] text-[var(--m-muted)]">{m.label} · {m.file_name ?? m.link?.replace(/^https?:\/\//, "")}</small></span><small className="text-[12px] text-[var(--m-muted)]">{m.created_at.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></li>)}</ul>
        )}
      </div>
    );
  }

  if (section === "marks") {
    if (classes.length === 0) return none;
    const chosen = classes.find((c) => c.offeringId === course) ?? classes[0];
    const [info] = await q<{ lab: boolean; status: string; note: string | null }>(
      `select (c.course_type = 'lab') lab, coalesce((select ms.status from exam.mark_sheets ms where ms.offering_id=o.id), 'draft') status, (select ms.note from exam.mark_sheets ms where ms.offering_id=o.id) note
         from acad.offerings o join acad.courses c on c.id=o.course_id where o.id=$1`, [chosen.offeringId]);
    const rows = await q<{ student_id: string; name: string; adm: string; mid1: string | null; mid2: string | null; lab: string | null; internal: string | null; final: boolean }>(
      `select x.student_id, st.full_name name, st.admission_no adm, r.mid1::text, r.mid2::text, r.lab_internal::text lab, r.internal_total::text internal, coalesce(r.status <> 'in_progress', false) final
         from acad.section_students x join sis.students st on st.id=x.student_id join acad.offerings o on o.id=$1 join acad.sections sc on sc.id=o.section_id
         left join exam.course_results r on r.student_id=x.student_id and r.course_id=o.course_id and r.academic_year_id=sc.academic_year_id where x.section_id=o.section_id order by st.full_name`, [chosen.offeringId]);
    const open = await scheduledExams({ query: async (s, p) => ({ rows: await q<never>(s, p ?? []) }) }, who.collegeId, chosen.offeringId);
    const on = new Set(open.map((e) => e.kind));
    const locked = info.status === "submitted" || info.status === "approved";
    const pill = { draft: "bg-[#f1efe9]", submitted: "bg-[#fff0e4]", approved: "bg-[#dcf3e6]", returned: "bg-[#fde8ea]" }[info.status] ?? "bg-[#f1efe9]";
    return (
      <div className="flex flex-col gap-4">
        <nav aria-label="Course" className="flex flex-wrap gap-2">{classes.map((c) => <Link key={c.offeringId} href={`${base}${base.includes("?") ? "&" : "?"}section=marks&course=${c.offeringId}`} className={c.offeringId === chosen.offeringId ? "sd-chip on" : "sd-chip"}>{c.code} · {c.label.split(" · ").slice(1).join(" ")}</Link>)}</nav>
        <section className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-lp-display text-[16px] font-bold">{chosen.code} {chosen.title}</h2><p className="text-[12.5px] text-[var(--m-muted)]">{chosen.label} · {info.lab ? `Lab internal out of ${LAB_MAX}` : `Mid 1 and Mid 2 out of ${MID_MAX}; internal total is their average out of 30`}</p></div>
            <span className={`rounded-full px-3 py-1 text-[12.5px] font-bold capitalize ${pill}`}>{info.status}</span></div>
          <p className="mt-3 flex flex-wrap gap-2 text-[12.5px]">{open.length === 0 ? <span className="rounded-xl bg-[#fff0e4] px-3 py-2"><b>No exam scheduled yet.</b> Marks open once the college adds this course's {info.lab ? "lab internal" : "Mid 1 and Mid 2"} to the exam schedule.</span> : open.map((e) => <span key={e.kind} className="rounded-full bg-[#e8f6ee] px-3 py-1 font-semibold">{{ mid_1: "Mid 1", mid_2: "Mid 2", lab_internal: "Lab internal" }[e.kind]} · {new Date(`${e.on}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}{e.room ? ` · ${e.room}` : ""}</span>)}</p>
          {info.note && info.status === "returned" && <p className="mt-3 rounded-xl bg-[#fde8ea] p-3 text-[13px]"><b>Returned:</b> {info.note}</p>}
          {rows.length === 0 ? <p className="mt-4 text-[13px] text-[var(--m-muted)]">No students in this class.</p> : (
            <ActionForm action={actions.marks} className="mt-4 flex flex-col gap-3">
              <input type="hidden" name="offeringId" value={chosen.offeringId} />
              <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-[13.5px]"><thead><tr className="text-[12px] text-[var(--m-muted)]"><th className="py-2">Student</th>{info.lab ? <th>Lab internal</th> : <><th>Mid 1</th><th>Mid 2</th></>}<th>Internal total</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.student_id} className="border-t border-[var(--m-rule)]"><td className="py-2"><b>{r.name}</b><br /><small className="text-[var(--m-muted)]">{r.adm}</small></td>
                    {info.lab ? <td><input name={`lab_${r.student_id}`} defaultValue={r.lab ?? ""} type="number" min={0} max={LAB_MAX} step="0.5" className="o-input !w-24" disabled={locked || r.final || !on.has("lab_internal")} aria-label={`Lab internal for ${r.name}`} /></td>
                      : <><td><input name={`m1_${r.student_id}`} defaultValue={r.mid1 ?? ""} type="number" min={0} max={MID_MAX} step="0.5" className="o-input !w-24" disabled={locked || r.final || !on.has("mid_1")} aria-label={`Mid 1 for ${r.name}`} /></td><td><input name={`m2_${r.student_id}`} defaultValue={r.mid2 ?? ""} type="number" min={0} max={MID_MAX} step="0.5" className="o-input !w-24" disabled={locked || r.final || !on.has("mid_2")} aria-label={`Mid 2 for ${r.name}`} /></td></>}
                    <td className="font-bold">{r.internal ?? "—"}</td></tr>))}</tbody></table></div>
              {!locked && open.length > 0 && <div className="flex flex-wrap gap-2"><button type="submit" name="do" value="save" className="o-btn">Save marks</button><button type="submit" name="do" value="submit" className="o-btn o-btn-ghost">Save and submit to the head of department</button></div>}
              {locked && <p className="text-[12.5px] text-[var(--m-muted)]">{info.status === "submitted" ? "Waiting for the head of department. It can be edited again if it is returned." : "Approved. Marks are final."}</p>}
            </ActionForm>
          )}
        </section>
      </div>
    );
  }

  // mentoring
  const [mentor] = who.authId ? await q<{ topics: string; about: string | null; open: boolean }>("select topics, about, open from social.mentors where college_id=$1 and user_id=$2", [who.collegeId, who.authId]) : [];
  const requests = who.authId ? await q<{ id: string; student_name: string; message: string; status: string }>("select id, student_name, message, status from social.mentor_requests where college_id=$1 and mentor_id=$2 order by (status='pending') desc, created_at desc limit 20", [who.collegeId, who.authId]) : [];
  return (
    <div className="flex flex-col gap-4">
      {!who.authId ? <EmptyState title="No sign-in yet" body="This staff member needs a sign-in before they can offer mentoring." /> : (
        <>
          <section className={CARD}><h2 className="mb-3 font-lp-display text-[16px] font-bold">Mentoring</h2>
            <ActionForm action={actions.mentorProfile} className="grid gap-3 sm:grid-cols-2">
              <Field label="Topics you can help with"><input name="topics" className="o-input" defaultValue={mentor?.topics ?? ""} placeholder="Research methods, GATE, projects" required maxLength={160} /></Field>
              <Field label="About"><input name="about" className="o-input" defaultValue={mentor?.about ?? ""} maxLength={400} /></Field>
              <label className="flex items-center gap-2 text-[13.5px] font-semibold"><input type="checkbox" name="open" defaultChecked={mentor?.open ?? true} /> Taking mentees</label>
              <div><button type="submit" className="o-btn">Save</button></div>
            </ActionForm></section>
          <h2 className="font-lp-display text-[17px] font-bold">Requests</h2>
          {requests.length === 0 ? <EmptyState title="No requests yet" body="Students who ask for mentoring appear here." /> : (
            <ul className={`${CARD} flex flex-col gap-3`}>{requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--m-rule)] pb-3 last:border-0 last:pb-0"><div className="min-w-0 flex-1"><b className="text-[14px]">{r.student_name}</b> <span className="text-[12px] capitalize text-[var(--m-muted)]">· {r.status}</span><p className="text-[13px]">{r.message}</p></div>
                {r.status === "pending" && <form action={actions.mentorAnswer} className="flex gap-2"><input type="hidden" name="requestId" value={r.id} /><button name="accept" value="1" className="o-btn">Accept</button><button name="accept" value="0" className="o-btn o-btn-ghost">Decline</button></form>}</li>))}</ul>
          )}
        </>
      )}
    </div>
  );
}
