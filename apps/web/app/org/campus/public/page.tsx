/* eslint-disable @next/next/no-img-element -- /_next/image is not served on this host, so pictures are plain <img> */
import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ExternalLink, Heart, Pin, PinOff, Trash2, Undo2, Upload } from "lucide-react";
import { campusAdmin } from "@/lib/campus/auth";
import { adminPosts, collegeById, followerCount, mediaUrl, type PublicPost } from "@/lib/campus/public-db";
import { KIND_META, dateParts } from "@/lib/campus/public-page";
import { PageHeader } from "@/components/org/ui";
import { PageSettingsForm, PostComposer } from "@/components/campus/PublicPageForms";
import { postOpAction } from "./actions";
import "@/components/campus/campus.css";

export const metadata: Metadata = { title: "Public page — Campus OS" };
export const dynamic = "force-dynamic";

const card = "rounded-[22px] border border-[#e8e6df] bg-[#fff] p-5 shadow-[0_1px_0_rgba(12,16,32,0.02)]";
const mini = "inline-flex items-center gap-1.5 rounded-full border border-[#e0ddd2] bg-[#fff] px-3 py-1.5 font-lp-body text-[12.5px] font-bold text-[#0c1020] hover:bg-[#f4f2ec]";

function Op({ id, op, children, danger }: { id: string; op: string; children: React.ReactNode; danger?: boolean }) {
  return (
    <form action={postOpAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="op" value={op} />
      <button type="submit" className={mini} style={danger ? { color: "#b4141f", borderColor: "#efc2c6" } : undefined}>{children}</button>
    </form>
  );
}

function Row({ p }: { p: PublicPost }) {
  const k = KIND_META[p.kind];
  const when = p.publishedAt ? dateParts(p.publishedAt).long : "Not published";
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-[#eceae2] bg-[#fff] p-4 sm:flex-row sm:items-center">
      {p.images[0] ? <img src={mediaUrl(p.images[0])} alt="" className="h-16 w-16 flex-none rounded-xl border border-[#eceae2] object-cover" /> : <span className="hidden h-16 w-16 flex-none rounded-xl bg-[#f4f2ec] sm:block" aria-hidden />}
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-2 font-lp-body text-[11.5px] font-extrabold uppercase tracking-wide">
          <span className="rounded-full px-2.5 py-0.5" style={{ background: k.soft, color: k.color }}>{k.label}</span>
          {p.status === "draft" && <span className="rounded-full bg-[#fff4d6] px-2.5 py-0.5 text-[#8a5a00]">Draft</span>}
          {p.pinned && <span className="rounded-full bg-[#0c1020] px-2.5 py-0.5 text-[#fff]">Pinned</span>}
        </div>
        <p className="truncate font-lp-body text-[15px] font-bold text-[#0c1020]">{p.title}</p>
        <p className="font-lp-body text-[12.5px] text-[#5b6075]">{when} · {p.authorName}{p.images.length ? ` · ${p.images.length} ${p.images.length === 1 ? "photo" : "photos"}` : ""}{p.attachmentName ? ` · ${p.attachmentName}` : ""}{p.status === "published" ? <span className="ml-2 inline-flex items-center gap-1"><Heart size={11} aria-hidden /> {p.likes}</span> : null}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {p.status === "draft" ? <Op id={p.id} op="publish"><Upload size={13} aria-hidden /> Publish</Op> : <Op id={p.id} op="unpublish"><Undo2 size={13} aria-hidden /> Unpublish</Op>}
        {p.status === "published" && (p.pinned ? <Op id={p.id} op="unpin"><PinOff size={13} aria-hidden /> Unpin</Op> : <Op id={p.id} op="pin"><Pin size={13} aria-hidden /> Pin</Op>)}
        <details className="relative">
          <summary className={`${mini} cursor-pointer list-none`} style={{ color: "#b4141f", borderColor: "#efc2c6" }}><Trash2 size={13} aria-hidden /> Delete</summary>
          <div className="absolute right-0 z-10 mt-2 w-56 rounded-2xl border border-[#e8e6df] bg-[#fff] p-3 shadow-lg">
            <p className="mb-2 font-lp-body text-[12.5px] text-[#5b6075]">Delete this post for good? This cannot be undone.</p>
            <Op id={p.id} op="delete" danger><Trash2 size={13} aria-hidden /> Yes, delete it</Op>
          </div>
        </details>
      </div>
    </li>
  );
}

export default async function PublicPageAdmin() {
  let collegeId: string;
  try {
    ({ collegeId } = await campusAdmin());
  } catch {
    notFound();
  }
  const [college, posts, followers] = await Promise.all([collegeById(collegeId), adminPosts(collegeId), followerCount(collegeId)]);
  if (!college) notFound();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `${host.startsWith("localhost") ? "http" : "https"}://${host}` : "";
  const path = `/college/${college.slug}`;
  const drafts = posts.filter((p) => p.status === "draft");
  const live = posts.filter((p) => p.status === "published");

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Public page"
        subtitle="Your college's public page is where visitors, students and parents get to know you. Post news, achievements, events, admissions and photos, and people can follow and like them."
        action={<Link href={path} target="_blank" rel="noopener noreferrer" className="o-btn inline-flex items-center gap-2"><ExternalLink size={15} aria-hidden /> View public page</Link>}
      />
      <div className={`${card} flex flex-wrap items-center gap-3`}>
        <span className="rounded-full px-3 py-1 font-lp-body text-[12.5px] font-extrabold" style={college.isPublic ? { background: "#e1f3e7", color: "#1f6b3a" } : { background: "#fde8ea", color: "#b4141f" }}>{college.isPublic ? "Public" : "Not public"}</span>
        <code className="min-w-0 flex-1 break-all rounded-xl bg-[#f4f2ec] px-3 py-2 font-lp-body text-[13px] text-[#0c1020]">{origin}{path}</code>
        <span className="font-lp-body text-[13px] font-bold text-[#5b6075]">{followers} {followers === 1 ? "follower" : "followers"}</span>
      </div>

      <section className={card} aria-labelledby="new-post">
        <h2 id="new-post" className="mb-4 font-[family-name:var(--font-campus-serif)] text-[20px] font-bold text-[#0c1020]">Share something with your followers</h2>
        <PostComposer />
      </section>

      <section className={card} aria-labelledby="posts">
        <h2 id="posts" className="mb-4 font-[family-name:var(--font-campus-serif)] text-[20px] font-bold text-[#0c1020]">Your posts <span className="font-lp-body text-[14px] font-semibold text-[#5b6075]">· {live.length} published, {drafts.length} {drafts.length === 1 ? "draft" : "drafts"}</span></h2>
        {posts.length === 0 ? <p className="font-lp-body text-[14px] text-[#5b6075]">Nothing yet. Write your first post above.</p> : <ul className="flex flex-col gap-2.5">{posts.map((p) => <Row key={p.id} p={p} />)}</ul>}
      </section>

      <section className={card} aria-labelledby="details">
        <h2 id="details" className="mb-4 font-[family-name:var(--font-campus-serif)] text-[20px] font-bold text-[#0c1020]">Page details</h2>
        <PageSettingsForm college={college} />
      </section>
    </div>
  );
}
