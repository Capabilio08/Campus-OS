import Link from "next/link";
import { Search } from "lucide-react";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { EmptyState } from "@/components/org/ui";
import { ink, initials } from "@/components/campus/people-shared";
import { startChatAction } from "../actions";

export default async function Messages({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await currentPerson();
  const q = (await searchParams).q?.trim().slice(0, 60) ?? "";
  const chats = await campusQueryParams<{ id: string; other: string; name: string | null; last: string | null; at: Date; unread: number }>(
    `select c.id, case when c.a=$2 then c.b else c.a end other,
            (select p.author_name from social.posts p where p.author_id = case when c.a=$2 then c.b else c.a end limit 1) name,
            (select body from social.messages m where m.conversation_id=c.id order by id desc limit 1) last, c.last_message_at at,
            (select count(*)::int from social.messages m where m.conversation_id=c.id and m.sender_id<>$2 and m.read_at is null) unread
       from social.conversations c where c.college_id=$1 and $2 in (c.a, c.b) order by c.last_message_at desc`, [me.collegeId, me.userId]);
  const names = chats.some((c) => !c.name) ? await campusQueryParams<{ id: string; name: string }>(
    `select auth_id id, full_name name from social.directory where college_id=$2 and auth_id = any($1::uuid[])`, [chats.map((c) => c.other), me.collegeId]) : [];
  // people to start a chat with: students and staff of this college whose accounts are known to the community
  const found = q.length >= 2 ? await campusQueryParams<{ id: string; name: string; sub: string }>(
    `select d.auth_id id, d.full_name name, d.sub from social.directory d where d.college_id=$1 and d.active and d.auth_id<>$2 and d.full_name ilike $3 order by 2 limit 20`, [me.collegeId, me.userId, `%${q}%`]) : [];
  return (
    <div className="flex max-w-[760px] flex-col gap-4">
      <h1 className="me-h">Messages</h1>
      <form className="sd-search" role="search"><Search size={20} aria-hidden /><input type="search" name="q" defaultValue={q} aria-label="Find someone to message" placeholder="Find a student or teacher by name" /><button type="submit">Find</button></form>
      {q.length >= 2 && (found.length === 0 ? <p className="text-[13.5px]">No one found for “{q}”.</p> : (
        <ul className="flex flex-col gap-2">{found.map((f) => <li key={f.id}><form action={startChatAction} className="sd-person"><input type="hidden" name="to" value={f.id} /><span className="sd-avatar" aria-hidden style={{ background: ink(f.name) }}>{initials(f.name)}</span><span className="min-w-0 flex-1"><b>{f.name}</b><small>{f.sub}</small></span><button type="submit" className="o-btn">Message</button></form></li>)}</ul>
      ))}
      {chats.length === 0 ? <EmptyState title="No conversations yet" body="Search for a classmate or teacher above to start one." /> : (
        <ul className="flex flex-col gap-2">{chats.map((c) => { const name = c.name ?? names.find((n) => n.id === c.other)?.name ?? "Someone"; return (
          <li key={c.id}><Link href={`/me/messages/${c.id}`} className="sd-person"><span className="sd-avatar" aria-hidden style={{ background: ink(name) }}>{initials(name)}</span><span className="min-w-0 flex-1"><b>{name}</b><small className="truncate">{c.last ?? "No messages yet"}</small></span>{c.unread > 0 && <em className="pl-badge">{c.unread}</em>}</Link></li>
        ); })}</ul>
      )}
    </div>
  );
}
