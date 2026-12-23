/* eslint-disable @next/next/no-img-element -- /_next/image is not served on this host, so pictures are plain <img> */
import Link from "next/link";
import { CalendarClock, MessageSquareText, Paperclip, Pin } from "lucide-react";
import { KIND_META, dateParts, timeAgo } from "@/lib/campus/public-page";
import { mediaUrl, type PublicCollege, type PublicPost } from "@/lib/campus/public-db";
import { LikeButton } from "./ActionButtons";
import { PostAdminMenu } from "./AdminTools";

export const initialsOf = (name: string): string => name.split(/[^A-Za-z]+/).filter((w) => w.length > 2).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "C";

export function Avatar({ college }: { college: Pick<PublicCollege, "name" | "logoPath"> }) {
  return <div className="pp-av">{college.logoPath ? <img src={mediaUrl(college.logoPath)} alt="" width={48} height={48} /> : initialsOf(college.name)}</div>;
}

/** One to four photos laid out like a feed: one wide, two side by side, one big and two small, or a grid with "+N". */
export function Photos({ images, href }: { images: string[]; href: string }) {
  if (images.length === 0) return null;
  const shown = images.slice(0, 4);
  const extra = images.length - shown.length;
  return (
    <div className={`pp-imgs n${shown.length}`}>
      {shown.map((p, i) => (
        <Link key={p} href={href} aria-label="Open the post">
          <img src={mediaUrl(p)} alt="" loading="lazy" decoding="async" />
          {i === shown.length - 1 && extra > 0 && <span className="more">+{extra}</span>}
        </Link>
      ))}
    </div>
  );
}

export function PostCard({ post, college, signedIn, admin = false }: { post: PublicPost; college: PublicCollege; signedIn: boolean; admin?: boolean }) {
  const k = KIND_META[post.kind];
  const href = `/college/${college.slug}/p/${post.id}`;
  const ev = post.kind === "event" && post.eventOn ? dateParts(post.eventOn) : null;
  const long = post.body.length > 320 || post.body.split("\n").length > 5;
  return (
    <article className={`pp-post${post.pinned ? " is-pinned" : ""}`}>
      {post.pinned && <div className="pp-pin"><Pin size={13} aria-hidden /> Pinned post</div>}
      <div className="pp-ph">
        <Avatar college={college} />
        <div className="pp-who"><strong>{college.name}</strong><small>{timeAgo(post.publishedAt)}</small></div>
        <span className="pp-kind" style={{ background: k.soft, color: k.color }}>{k.label}</span>
        {admin && <PostAdminMenu postId={post.id} pinned={post.pinned} status={post.status} />}
      </div>
      <h3><Link href={href}>{post.title}</Link></h3>
      <p className="pp-text">{post.body}</p>
      {long && <Link href={href} className="pp-seemore">…see more</Link>}
      {ev && <div className="pp-when"><CalendarClock size={15} aria-hidden /> {ev.long}, {ev.time}</div>}
      <Photos images={post.images} href={href} />
      {post.attachmentPath && <div><a className="pp-attach" href={mediaUrl(post.attachmentPath)} target="_blank" rel="noopener noreferrer"><Paperclip size={14} aria-hidden /> {post.attachmentName ?? "Attachment"}</a></div>}
      <div className="pp-foot">
        <LikeButton slug={college.slug} postId={post.id} likes={post.likes} liked={post.liked} signedIn={signedIn} />
        <Link href={href} className="pp-act"><MessageSquareText size={18} aria-hidden /> Open &amp; share</Link>
      </div>
    </article>
  );
}
