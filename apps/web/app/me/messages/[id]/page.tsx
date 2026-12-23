import Link from "next/link";
import { notFound } from "next/navigation";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { ActionForm } from "@/components/campus/ActionForm";
import { Poller } from "@/components/campus/social/Poller";
import { messageAction } from "../../actions";

export default async function Chat({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentPerson();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [c] = await campusQueryParams<{ other: string }>("select case when a=$3 then b else a end other from social.conversations where id=$2 and college_id=$1 and $3 in (a,b)", [me.collegeId, id, me.userId]);
  if (!c) notFound();
  const [who] = await campusQueryParams<{ name: string | null }>(
    `select coalesce((select author_name from social.posts where author_id=$1 limit 1), (select d.full_name from social.directory d where d.auth_id=$1 and d.college_id=$2 limit 1)) name`, [c.other, me.collegeId]);
  const messages = await campusQueryParams<{ id: string; sender_id: string; body: string; created_at: Date }>("select id, sender_id, body, created_at from (select * from social.messages where conversation_id=$1 order by id desc limit 100) t order by id", [id]);
  await campusQueryParams("update social.messages set read_at=now() where conversation_id=$1 and sender_id<>$2 and read_at is null", [id, me.userId]);
  const clock = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  return (
    <div className="flex max-w-[760px] flex-col gap-3">
      <Poller />
      <Link href="/me/messages" className="self-start font-semibold underline underline-offset-4">← All messages</Link>
      <h1 className="me-h">{who?.name ?? "Conversation"}</h1>
      <div className="pl-chat" aria-live="polite">
        {messages.length === 0 && <p className="text-[13px] text-[var(--m-muted)]">Say hello.</p>}
        {messages.map((m) => <p key={m.id} className={m.sender_id === me.userId ? "mine" : undefined}>{m.body}<small>{clock(m.created_at)}</small></p>)}
      </div>
      <ActionForm action={messageAction} className="pl-reply"><input type="hidden" name="conversationId" value={id} /><input name="body" aria-label="Message" className="o-input" placeholder="Write a message…" maxLength={2000} required autoComplete="off" /><button type="submit" className="o-btn">Send</button></ActionForm>
    </div>
  );
}
