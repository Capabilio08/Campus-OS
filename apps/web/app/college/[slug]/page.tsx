import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CollegePublicView } from "@/components/campus/public/CollegePublicView";
import { collegeBySlug, kindCounts, publishedPosts, upcomingEvents } from "@/lib/campus/public-db";
import { isKind } from "@/lib/campus/public-page";

// Always live: a notice posted a minute ago must be on the page now.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }>; searchParams: Promise<{ k?: string; q?: string; page?: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const college = await collegeBySlug((await params).slug);
  if (!college?.isPublic) return { title: "Campus OS" };
  return { title: `${college.name} — Notices and updates`, description: college.tagline ?? `Circulars, news and updates from ${college.name}.` };
}

export default async function CollegePublicPage({ params, searchParams }: Params) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const college = await collegeBySlug(slug);
  if (!college || !college.isPublic) notFound();
  const kind = isKind(sp.k) ? sp.k : undefined;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const page = Math.max(1, Math.min(500, Math.floor(Number(sp.page) || 1)));
  const [feed, counts, events] = await Promise.all([publishedPosts(college.collegeId, { kind, q, page }), kindCounts(college.collegeId), upcomingEvents(college.collegeId)]);
  return <CollegePublicView college={college} rows={feed.rows} total={feed.total} counts={counts} events={events} kind={kind} q={q} page={page} />;
}
