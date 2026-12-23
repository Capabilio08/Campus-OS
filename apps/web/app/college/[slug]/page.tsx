import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CollegePublicView, isTab } from "@/components/campus/public/CollegePublicView";
import { getAuthedUser } from "@/lib/supabase/auth";
import { viewerIsCollegeAdmin } from "@/lib/campus/public-admin";
import { adminDrafts, collegeBySlug, events, followerCount, gallery, isFollowing, kindCounts, programmeNames, publishedPosts } from "@/lib/campus/public-db";
import { isKind } from "@/lib/campus/public-page";

// Always live: a post made a minute ago must be on the page now, and likes and follows are per person.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; k?: string; q?: string; page?: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const college = await collegeBySlug((await params).slug);
  if (!college?.isPublic) return { title: "Campus OS" };
  return { title: `${college.name} | Campus OS`, description: college.tagline ?? `Follow ${college.name} for updates, events and achievements.` };
}

export default async function CollegePublicPage({ params, searchParams }: Params) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const college = await collegeBySlug(slug);
  if (!college || !college.isPublic) notFound();
  const { user } = await getAuthedUser();
  const viewerId = user?.id ?? null;
  const tab = isTab(sp.tab) ? sp.tab : "home";
  const kind = isKind(sp.k) ? sp.k : undefined;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const page = Math.max(1, Math.min(500, Math.floor(Number(sp.page) || 1)));
  const id = college.collegeId;
  const admin = await viewerIsCollegeAdmin(id);
  const none = Promise.resolve([] as never[]);
  const [drafts, followers, following, programmes, upcoming, past, photos, feed, counts] = await Promise.all([
    admin && tab === "home" ? adminDrafts(id) : Promise.resolve([] as never[]),
    followerCount(id),
    isFollowing(id, viewerId),
    tab === "home" || tab === "about" ? programmeNames(id) : Promise.resolve([] as string[]),
    tab === "home" || tab === "events" ? events(id, "upcoming", 12, viewerId) : none,
    tab === "events" ? events(id, "past", 12, viewerId) : none,
    tab === "photos" ? gallery(id) : none,
    tab === "home" ? publishedPosts(id, { kind, q, page, viewerId }) : Promise.resolve({ rows: [], total: 0 }),
    tab === "home" ? kindCounts(id) : Promise.resolve({} as Record<string, number>),
  ]);
  return <CollegePublicView college={college} tab={tab} signedIn={Boolean(user)} admin={admin} drafts={drafts} followers={followers} following={following} programmes={programmes} upcoming={upcoming} past={past} photos={photos} feed={{ ...feed, counts, kind, q, page }} />;
}
