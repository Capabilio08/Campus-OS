/* eslint-disable @next/next/no-img-element -- /_next/image is not served on this host, so pictures are plain <img> */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, Download } from "lucide-react";
import { Avatar, PostCard } from "@/components/campus/public/PostCard";
import { LikeButton } from "@/components/campus/public/ActionButtons";
import { PublicFrame } from "@/components/campus/public/CollegePublicView";
import { ShareBar } from "@/components/campus/public/ShareBar";
import { getAuthedUser } from "@/lib/supabase/auth";
import { collegeBySlug, latestPosts, mediaUrl, publishedPost } from "@/lib/campus/public-db";
import { KIND_META, dateParts, excerpt, linkify, paragraphs, timeAgo } from "@/lib/campus/public-page";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string; id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, id } = await params;
  const college = await collegeBySlug(slug);
  const post = college?.isPublic ? await publishedPost(college.collegeId, id) : null;
  return post && college ? { title: `${post.title} | ${college.name}`, description: excerpt(post.body, 160) } : { title: "Campus OS" };
}

export default async function PostPage({ params }: Params) {
  const { slug, id } = await params;
  const college = await collegeBySlug(slug);
  if (!college || !college.isPublic) notFound();
  const { user } = await getAuthedUser();
  const post = await publishedPost(college.collegeId, id, user?.id ?? null);
  if (!post) notFound();
  const more = await latestPosts(college.collegeId, post.id, 3, user?.id ?? null);
  const k = KIND_META[post.kind];
  const ev = post.kind === "event" && post.eventOn ? dateParts(post.eventOn) : null;
  return (
    <PublicFrame college={college} signedIn={Boolean(user)}>
      <div className="pp-wrap" style={{ maxWidth: 760 }}>
        <Link href={`/college/${college.slug}`} className="pp-back"><ArrowLeft size={15} aria-hidden /> Back to {college.name}</Link>
        <article className="pp-art">
          <div className="pp-ph">
            <Avatar college={college} />
            <div className="pp-who"><strong>{college.name}</strong><small>{timeAgo(post.publishedAt)} · {post.authorName}</small></div>
            <span className="pp-kind" style={{ background: k.soft, color: k.color }}>{k.label}</span>
          </div>
          <h1>{post.title}</h1>
          {ev && <div className="pp-when" style={{ marginBottom: 14 }}><CalendarClock size={15} aria-hidden /> {ev.long} at {ev.time}</div>}
          <div className="pp-prose">
            {paragraphs(post.body).map((p, i) => (
              <p key={i}>{linkify(p).map((part, j) => part.href ? <a key={j} href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a> : <span key={j}>{part.text}</span>)}</p>
            ))}
          </div>
          {post.images.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, margin: "18px -26px 0" }}>
              {post.images.map((p) => <a key={p} href={mediaUrl(p)} target="_blank" rel="noopener noreferrer"><img src={mediaUrl(p)} alt="" loading="lazy" style={{ width: "100%", display: "block" }} /></a>)}
            </div>
          )}
          {post.attachmentPath && <div><a className="pp-attach" href={mediaUrl(post.attachmentPath)} target="_blank" rel="noopener noreferrer"><Download size={14} aria-hidden /> {post.attachmentName ?? "Download"}</a></div>}
          <div className="pp-foot" style={{ marginTop: 18 }}>
            <LikeButton slug={college.slug} postId={post.id} likes={post.likes} liked={post.liked} signedIn={Boolean(user)} />
          </div>
          <ShareBar title={`${post.title} | ${college.name}`} />
        </article>
        {more.length > 0 && (
          <section aria-label="More from the college" style={{ marginBottom: 50 }}>
            <h2 style={{ fontSize: 18, margin: "0 0 12px" }}>More from {college.name}</h2>
            <div className="pp-feed">{more.map((m) => <PostCard key={m.id} post={m} college={college} signedIn={Boolean(user)} />)}</div>
          </section>
        )}
      </div>
    </PublicFrame>
  );
}
