import { HostelCorner } from "../HostelCorner";
import { ConcernCard } from "../ConcernCard";
import Link from "next/link";
import { Flame, GraduationCap, Library, Settings, Home, Hash, MessageCircle, Newspaper, Shield, UserCheck, UserPlus, Users } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { identityOf } from "@/lib/campus/identity";
import type { Person } from "@/lib/campus/person";
import { createServiceClient } from "@/lib/supabase/service";
import { loadTrendingNews, type NewsItem } from "@/lib/pulse/news";
import { followAction } from "@/app/me/actions";
import { ink, initials } from "../people-shared";

const CARD = "rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5";
export const MENU = [
  { href: "/me", label: "My feed", icon: Home },
  { href: "/me?show=following", label: "Following", icon: UserCheck },
  { href: "/me?show=trending", label: "Trending", icon: Flame },
  { href: "/me/groups", label: "Communities", icon: Users },
  { href: "/me/mentors", label: "Mentors", icon: GraduationCap },
  { href: "/me/messages", label: "Messages", icon: MessageCircle },
] as const;

/** The left column, laid out like Capabilio Pulse: profile card with three counts, then the menu. */
export async function ProfileCard({ me, readOnly, extra, tabMenu }: { me: Person; readOnly?: boolean; extra?: React.ReactNode; tabMenu?: { base: string; active: string } }) {
  const [id, [counts], hostel] = await Promise.all([
    identityOf(me.email, me.collegeId),
    campusQueryParams<{ posts: number; followers: number; following: number; unread: number }>(
      `select (select count(*)::int from social.posts where college_id=$1 and author_id=$2 and removed_at is null) posts,
              (select count(*)::int from social.follows where college_id=$1 and followed_id=$2) followers, (select count(*)::int from social.follows where college_id=$1 and follower_id=$2) following,
              (select count(*)::int from social.messages m join social.conversations c on c.id=m.conversation_id where c.college_id=$1 and $2 in (c.a,c.b) and m.sender_id<>$2 and m.read_at is null) unread`, [me.collegeId, me.userId]),
    me.kind === "student" && me.studentId ? campusQueryParams<{ block: string | null; room: string | null }>("select hostel_block block, room_no room from campus.student_services where college_id=$1 and student_id=$2 and residence='hostel'", [me.collegeId, me.studentId]) : Promise.resolve([]),
  ]);
  const stat = (n: number, label: string, href: string) => (
    <Link href={readOnly ? "#" : href} className="flex flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 hover:bg-[#faf9f5]"><b className="font-lp-display text-[18px]">{n}</b><span className="text-[11.5px] text-[var(--m-muted)]">{label}</span></Link>
  );
  return (
    <>
      <section className="overflow-hidden rounded-3xl border border-[var(--m-rule)] bg-[#fff] p-5 pt-0" aria-label="Your profile">
        <div aria-hidden className="-mx-5 h-16 bg-gradient-to-r from-[#ecebfb] to-[#fde6d4]" />
        <Link href={readOnly ? "#" : "/me/people/me"} className="-mt-8 flex flex-col items-center text-center">
          <span className="grid h-16 w-16 place-items-center rounded-full border-4 border-[#fff] font-lp-display text-[22px] font-bold text-[#fff]" style={{ background: ink(me.name) }} aria-hidden>{initials(me.name)}</span>
          <span className="mt-3 font-lp-display text-[16px] font-bold">{me.name}</span>
          <span className="mt-0.5 text-[12.5px] font-medium text-[#0f7a6b]">{id.headline}</span>
          <span className="mt-0.5 text-[12px] text-[var(--m-muted)]">{id.detail}{id.elo ? ` · ELO ${id.elo}` : ""}</span>
        </Link>
        <div className="mt-4 grid grid-cols-3 gap-1 border-t border-[var(--m-rule)] pt-3 text-center">
          {stat(counts.posts, "My posts", "/me/people/me")}{stat(counts.following, "I follow", "/me?show=following")}{stat(counts.followers, "They follow", "/me/people/me")}
        </div>
      </section>
      {extra}
      {!readOnly && hostel.length > 0 && <HostelCorner collegeId={me.collegeId} studentId={me.studentId!} where={[hostel[0].block ? `Block ${hostel[0].block}` : null, hostel[0].room ? `Room ${hostel[0].room}` : null].filter(Boolean).join(", ") || "Hostel"} />}
      {!readOnly && <ConcernCard />}
      {tabMenu && (
        <nav aria-label="Community sections" className="flex flex-col gap-1 rounded-3xl border border-[var(--m-rule)] bg-[#fff] p-2">
          {MENU.map(({ href, label, icon: Icon }, i) => {
            const key = ["feed", "following", "trending", "communities", "mentors", "messages"][i];
            const on = tabMenu.active === key;
            return (
              <Link key={key} href={`${tabMenu.base}&section=${key}`} aria-current={on ? "page" : undefined} className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[14px] font-bold transition-colors ${on ? "bg-[#0c1020] text-[#fff]" : "text-[var(--m-muted)] hover:bg-[#f4f2ec] hover:text-[var(--m-ink)]"}`}>
                <Icon size={17} aria-hidden /><span>{label}</span>
              </Link>
            );
          })}
        </nav>
      )}
      {!readOnly && !tabMenu && (
        <nav aria-label="Community sections" className="flex flex-col gap-1 rounded-3xl border border-[var(--m-rule)] bg-[#fff] p-2">
          {MENU.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[14px] font-bold text-[var(--m-muted)] transition-colors hover:bg-[#f4f2ec] hover:text-[var(--m-ink)]">
              <Icon size={17} aria-hidden /><span>{label}</span>{label === "Messages" && counts.unread > 0 && <i className="ml-auto rounded-full bg-[#ff5701] px-2 text-[11px] font-bold not-italic leading-[18px]">{counts.unread}</i>}
            </Link>
          ))}
          <Link href={me.kind === "staff" ? "/me/teach" : "/me/classes"} className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[14px] font-bold text-[var(--m-muted)] transition-colors hover:bg-[#f4f2ec] hover:text-[var(--m-ink)]"><Library size={17} aria-hidden /><span>{me.kind === "staff" ? "Teaching" : "My classes"}</span></Link>
          <Link href={me.kind === "staff" ? "/me/profile" : "/me/people/me"} className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[14px] font-bold text-[var(--m-muted)] transition-colors hover:bg-[#f4f2ec] hover:text-[var(--m-ink)]"><Settings size={17} aria-hidden /><span>Edit profile</span></Link>
          {me.isAdmin && <Link href="/org/campus/community" className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[14px] font-bold text-[var(--m-muted)] hover:bg-[#f4f2ec]"><Shield size={17} aria-hidden /><span>Moderation</span></Link>}
        </nav>
      )}
    </>
  );
}

async function news(): Promise<NewsItem[]> {
  try { return await Promise.race([loadTrendingNews(createServiceClient()), new Promise<NewsItem[]>((r) => setTimeout(() => r([]), 4000))]); } catch { return []; }
}

/** The right column: people to follow with a reason, tags trending this week, tech news, and what the college has announced. */
export async function SideRail({ me, readOnly }: { me: Person; readOnly?: boolean }) {
  const [tags, announcements, suggest, headlines] = await Promise.all([
    campusQueryParams<{ tag: string; n: number }>(
      `select lower(m[1]) tag, count(*)::int n from social.posts p, regexp_matches(p.body, '#([A-Za-z0-9_]{2,30})', 'g') m
        where p.college_id=$1 and p.removed_at is null and p.group_id is null and p.created_at > now() - interval '7 days' group by 1 order by 2 desc, 1 limit 6`, [me.collegeId]),
    campusQueryParams<{ id: string; body: string; created_at: Date }>("select id, body, created_at from social.posts where college_id=$1 and author_kind='college' and removed_at is null order by created_at desc limit 3", [me.collegeId]),
    campusQueryParams<{ id: string; name: string; sub: string; reason: string }>(
      `select d.auth_id id, d.full_name name, d.sub,
              case when d.kind='student' and d.sub = me.sub then 'Same course as you' when d.kind='staff' then 'Teaches at your college' else 'At your college' end reason,
              (d.kind='student' and d.sub = me.sub) same
         from social.directory d left join social.directory me on me.auth_id=$2 and me.college_id=$1
        where d.college_id=$1 and d.active and d.auth_id<>$2 and not exists (select 1 from social.follows f where f.college_id=$1 and f.follower_id=$2 and f.followed_id=d.auth_id)
        order by same desc nulls last, d.full_name limit 4`, [me.collegeId, me.userId]),
    news(),
  ]);
  const H = ({ icon: Icon, children }: { icon: typeof Hash; children: React.ReactNode }) => <h2 className="flex items-center gap-2 font-lp-display text-[15px] font-bold"><Icon size={15} className="text-[#ff5701]" aria-hidden />{children}</h2>;
  return (
    <aside aria-label="Suggestions and news" className="flex flex-col gap-4">
      <section className={CARD}>
        <H icon={UserPlus}>People to follow</H>
        {suggest.length === 0 ? <p className="mt-3 text-[12.5px] text-[var(--m-muted)]">People from your college appear here to follow.</p> : (
          <ul className="mt-3 flex flex-col gap-4">{suggest.map((p) => (
            <li key={p.id} className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[12px] font-bold text-[#fff]" style={{ background: ink(p.name) }} aria-hidden>{initials(p.name)}</span>
              <div className="min-w-0 flex-1"><Link href={readOnly ? "#" : `/me/people/${p.id}`} className="block truncate text-[13px] font-semibold hover:underline">{p.name}</Link><p className="truncate text-[12px] font-medium text-[#0f7a6b]">{p.sub}</p><p className="truncate text-[11.5px] text-[var(--m-muted)]">{p.reason}</p></div>
              {!readOnly && <form action={followAction}><input type="hidden" name="to" value={p.id} /><input type="hidden" name="follow" value="1" /><button type="submit" className="rounded-full bg-[#0c1020] px-3 py-1.5 text-[12px] font-semibold text-[#fff]">Follow</button></form>}
            </li>))}</ul>
        )}
      </section>
      <section className={CARD}>
        <H icon={Hash}>Trending this week</H>
        {tags.length === 0 ? <p className="mt-3 text-[12.5px] text-[var(--m-muted)]">Tags people use in posts show up here. Try #projects or #internships.</p> : (
          <ul className="mt-3 flex flex-col">{tags.map((t) => <li key={t.tag}><Link href={readOnly ? "#" : `/me?tag=${t.tag}`} className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-[#faf9f5]"><span className="text-[13.5px] font-medium">#{t.tag}</span><span className="text-[11px] text-[var(--m-muted)]">{t.n} {t.n === 1 ? "post" : "posts"}</span></Link></li>)}</ul>
        )}
      </section>
      {announcements.length > 0 && (
        <section className={CARD}>
          <H icon={Shield}>From the college</H>
          <ul className="mt-3 flex flex-col gap-3">{announcements.map((n) => <li key={n.id}><p className="text-[13px] font-semibold leading-snug">{n.body.length > 100 ? `${n.body.slice(0, 100)}…` : n.body}</p><small className="text-[11px] text-[var(--m-muted)]">{n.created_at.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></li>)}</ul>
        </section>
      )}
      <section className={CARD} aria-label="Tech news">
        <H icon={Newspaper}>Tech news</H>
        {headlines.length === 0 ? <p className="mt-3 text-[12.5px] text-[var(--m-muted)]">No big stories right now. Check back soon.</p> : (
          <ul className="mt-3 flex flex-col gap-3">{headlines.slice(0, 4).map((n) => <li key={n.id}><a href={n.url} target="_blank" rel="noopener noreferrer" className="group block rounded-lg px-2 py-1.5 hover:bg-[#faf9f5]"><span className="block text-[13px] font-semibold leading-snug group-hover:underline">{n.title}</span><span className="mt-0.5 block text-[11px] text-[var(--m-muted)]">{n.source} · {n.points} points · {n.comments} comments</span></a></li>)}</ul>
        )}
      </section>
    </aside>
  );
}
