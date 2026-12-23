import Link from "next/link";
import { CalendarClock, Paperclip, Pin } from "lucide-react";
import { KIND_META, dateParts, excerpt, isFresh, readingMinutes } from "@/lib/campus/public-page";
import type { PublicPost } from "@/lib/campus/public-db";

/** The big date block: an event shows the day it happens, everything else the day it was posted. */
export function DateBlock({ post }: { post: PublicPost }) {
  const k = KIND_META[post.kind];
  const when = post.kind === "event" && post.eventOn ? post.eventOn : post.publishedAt;
  if (!when) return <div className="pp-date" style={{ background: k.soft, color: k.color }}><b>—</b></div>;
  const d = dateParts(when);
  const pinned = post.pinned;
  return (
    <div className="pp-date" style={pinned ? { background: "#ffffff1c", color: "#fff" } : { background: k.soft, color: k.color }}>
      <b>{d.day}</b>
      <span>{d.month}</span>
    </div>
  );
}

export function PostCard({ post, slug }: { post: PublicPost; slug: string }) {
  const k = KIND_META[post.kind];
  const posted = post.publishedAt ? dateParts(post.publishedAt) : null;
  const ev = post.kind === "event" && post.eventOn ? dateParts(post.eventOn) : null;
  return (
    <Link href={`/college/${slug}/p/${post.id}`} className={`pp-post${post.pinned ? " is-pinned" : ""}${post.important ? " is-important" : ""}`}>
      <DateBlock post={post} />
      <div style={{ minWidth: 0 }}>
        <div className="pp-line">
          <span className="pp-kind" style={post.pinned ? { background: "#fff", color: k.color } : { background: k.soft, color: k.color }}>{k.label}</span>
          {post.important && <span className="pp-flag hot">Important</span>}
          {post.pinned && <span className="pp-flag" style={{ background: "#ffffff1c", color: "#fff" }}><Pin size={11} aria-hidden /> Pinned</span>}
          {isFresh(post.publishedAt) && <span className="pp-flag new">New</span>}
        </div>
        <h3>{post.title}</h3>
        <p className="pp-excerpt">{excerpt(post.body)}</p>
        <div className="pp-meta">
          {ev && <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><CalendarClock size={14} aria-hidden /> {ev.long}, {ev.time}</span>}
          {posted && <span>Posted {posted.long}</span>}
          <span>{readingMinutes(post.body)} min read</span>
          {post.attachmentPath && <span className="pp-attach"><Paperclip size={13} aria-hidden /> {post.attachmentName ?? "Attachment"}</span>}
        </div>
      </div>
    </Link>
  );
}
