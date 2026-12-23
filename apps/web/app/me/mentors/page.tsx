import Link from "next/link";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { ActionForm } from "@/components/campus/ActionForm";
import { Field } from "@/components/campus/Form";
import { EmptyState } from "@/components/org/ui";
import { ink, initials } from "@/components/campus/people-shared";
import { mentorAnswerAction, mentorProfileAction, mentorRequestAction } from "../actions";

export default async function Mentors() {
  const me = await currentPerson();
  const [mentors, mine, incoming, sent] = await Promise.all([
    campusQueryParams<{ user_id: string; name: string; topics: string; about: string | null; waiting: boolean }>(
      `select m.user_id, m.name, m.topics, m.about, exists(select 1 from social.mentor_requests r where r.college_id=$1 and r.student_id=$2 and r.mentor_id=m.user_id and r.status='pending') waiting
         from social.mentors m where m.college_id=$1 and m.open and m.user_id<>$2 order by m.name`, [me.collegeId, me.userId]),
    campusQueryParams<{ topics: string; about: string | null; open: boolean }>("select topics, about, open from social.mentors where college_id=$1 and user_id=$2", [me.collegeId, me.userId]),
    campusQueryParams<{ id: string; student_name: string; message: string }>("select id, student_name, message from social.mentor_requests where college_id=$1 and mentor_id=$2 and status='pending' order by created_at", [me.collegeId, me.userId]),
    campusQueryParams<{ name: string; status: string }>("select m.name, r.status from social.mentor_requests r join social.mentors m on m.college_id=r.college_id and m.user_id=r.mentor_id where r.college_id=$1 and r.student_id=$2 order by r.created_at desc limit 10", [me.collegeId, me.userId]),
  ]);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="me-h">Mentors</h1>
      {incoming.length > 0 && (
        <section className="o-card p-5"><h2 className="sd-h !text-[17px]">Requests waiting for you ({incoming.length})</h2>
          {incoming.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--m-rule)] py-3 last:border-0">
              <div className="min-w-0 flex-1"><b>{r.student_name}</b><p className="text-[13.5px]">{r.message}</p></div>
              <form action={mentorAnswerAction} className="flex gap-2"><input type="hidden" name="requestId" value={r.id} /><button name="accept" value="1" className="o-btn">Accept and chat</button><button name="accept" value="0" className="o-btn o-btn-ghost">Decline</button></form>
            </div>))}
        </section>
      )}
      <h2 className="sd-h">Find a mentor</h2>
      {mentors.length === 0 ? <EmptyState title="No mentors yet" body="Teachers and senior students who offer to mentor appear here." /> : (
        <div className="grid gap-4 sm:grid-cols-2">{mentors.map((m) => (
          <article key={m.user_id} className="sd-dept" style={{ "--sd": ink(m.name) } as React.CSSProperties}>
            <div className="flex items-center gap-3"><span className="sd-avatar" aria-hidden style={{ background: ink(m.name) }}>{initials(m.name)}</span><h3 className="!text-[16px] !font-bold"><Link href={`/me/people/${m.user_id}`}>{m.name}</Link></h3></div>
            <p className="text-[13px] font-semibold">{m.topics}</p>{m.about && <p className="sd-progs !min-h-0">{m.about}</p>}
            {m.waiting ? <p className="text-[12.5px] font-semibold text-[#8a5a00]">Request sent. Waiting for a reply.</p> : (
              <ActionForm action={mentorRequestAction} className="flex gap-2"><input type="hidden" name="mentorId" value={m.user_id} /><input name="message" className="o-input" placeholder="What would you like help with?" minLength={3} maxLength={500} required /><button type="submit" className="o-btn">Ask</button></ActionForm>
            )}
          </article>))}</div>
      )}
      {sent.length > 0 && <p className="text-[13px] text-[var(--m-muted)]">Your requests: {sent.map((s) => `${s.name} (${s.status})`).join(", ")}</p>}
      <details className="o-card p-5" open={!mine[0]}><summary className="cursor-pointer font-bold">{mine[0] ? "Your mentoring profile" : "+ Offer to mentor others"}</summary>
        <ActionForm action={mentorProfileAction} className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Topics you can help with"><input name="topics" className="o-input" defaultValue={mine[0]?.topics ?? ""} placeholder="DSA, interviews, web development" required maxLength={160} /></Field>
          <Field label="About you"><input name="about" className="o-input" defaultValue={mine[0]?.about ?? ""} maxLength={400} /></Field>
          <label className="flex items-center gap-2 text-[13.5px] font-semibold"><input type="checkbox" name="open" defaultChecked={mine[0]?.open ?? true} /> Taking requests</label>
          <div><button type="submit" className="o-btn">Save</button></div>
        </ActionForm></details>
    </div>
  );
}
