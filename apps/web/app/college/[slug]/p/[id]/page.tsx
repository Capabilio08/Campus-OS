import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, Download } from "lucide-react";
import { DateBlock, PostCard } from "@/components/campus/public/PostCard";
import { PublicFrame } from "@/components/campus/public/CollegePublicView";
import { ShareBar } from "@/components/campus/public/ShareBar";
import { attachmentUrl, collegeBySlug, latestPosts, publishedPost } from "@/lib/campus/public-db";
import { KIND_META, dateParts, excerpt, linkify, paragraphs, readingMinutes } from "@/lib/campus/public-page";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string; id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, id } = await params;
  const college = await collegeBySlug(slug);
  const post = college?.isPublic ? await publishedPost(college.collegeId, id) : null;
  return post && college ? { title: `${post.title} — ${college.name}`, description: excerpt(post.body, 160) } : { title: "Campus OS" };
}

export default async function PostPage({ params }: Params) {
  const { slug, id } = await params;
  const college = await collegeBySlug(slug);
  if (!college || !college.isPublic) notFound();
  const post = await publishedPost(college.collegeId, id);
  if (!post) notFound();
  const more = await latestPosts(college.collegeId, post.id);
  const k = KIND_META[post.kind];
  const posted = post.publishedAt ? dateParts(post.publishedAt) : null;
  const ev = post.kind === "event" && post.eventOn ? dateParts(post.eventOn) : null;
  return (
    <PublicFrame college={college} showSearch={false}>
      <article className="pp-art">
        <Link href={`/college/${college.slug}`} className="pp-back"><ArrowLeft size={15} aria-hidden /> All notices and updates</Link>
        <div className="pp-line">
          <span className="pp-kind" style={{ background: k.soft, color: k.color }}>{k.label}</span>
          {post.important && <span className="pp-flag hot">Important</span>}
        </div>
        <h1>{post.title}</h1>
        <div className="pp-meta">
          {posted && <span>{posted.long}</span>}
          <span>By {post.authorName}</span>
          <span>{readingMinutes(post.body)} min read</span>
        </div>
        {ev && <div className="pp-eventbox"><span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><CalendarClock size={18} aria-hidden /> {ev.long} at {ev.time}</span></div>}
        <div className="pp-prose">
          {paragraphs(post.body).map((p, i) => (
            <p key={i}>{linkify(p).map((part, j) => part.href ? <a key={j} href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a> : <span key={j}>{part.text}</span>)}</p>
          ))}
        </div>
        {post.attachmentPath && (
          <a className="pp-file" href={attachmentUrl(post.attachmentPath)} target="_blank" rel="noopener noreferrer">
            <b>{post.attachmentName?.toLowerCase().endsWith(".pdf") ? "PDF" : "FILE"}</b>
            <div><strong>{post.attachmentName ?? "Attachment"}</strong><small>Open or download</small></div>
            <Download size={18} aria-hidden />
          </a>
        )}
        <ShareBar title={`${post.title} — ${college.name}`} />
        {more.length > 0 && (
          <section aria-label="More from the college">
            <h2 style={{ fontSize: 18, margin: "10px 0 14px" }}>More from {college.name}</h2>
            <div className="pp-feed">{more.map((m) => <PostCard key={m.id} post={m} slug={college.slug} />)}</div>
          </section>
        )}
      </article>
    </PublicFrame>
  );
}
