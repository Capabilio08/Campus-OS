import { notFound } from "next/navigation";
import { CollegePublicView, isTab } from "@/components/campus/public/CollegePublicView";
import { getAuthedUser } from "@/lib/supabase/auth";
import { viewerIsCollegeAdmin } from "@/lib/campus/public-admin";
import { adminDrafts, collegeBySlug, events, followerCount, gallery, isFollowing, kindCounts, programmeNames, publishedPosts } from "@/lib/campus/public-db";
import { isKind } from "@/lib/campus/public-page";

export interface PageQuery { tab?: string; k?: string; q?: string; page?: string }

/**
 * Loads everything the college page shows and renders it. Used twice: for visitors at /college/<slug>, and inside the
 * workspace (with the sidebar) at /org/campus/public. The college's own admin can always open the page, even when it is switched off.
 */
export async function CollegePage({ slug, sp, embedded = false }: { slug: string; sp: PageQuery; embedded?: boolean }) {
  const college = await collegeBySlug(slug);
  if (!college) notFound();
  const admin = await viewerIsCollegeAdmin(college.collegeId);
  if (!college.isPublic && !admin) notFound();
  const { user } = await getAuthedUser();
  const viewerId = user?.id ?? null;
  const tab = isTab(sp.tab) ? sp.tab : "home";
  const kind = isKind(sp.k) ? sp.k : undefined;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const page = Math.max(1, Math.min(500, Math.floor(Number(sp.page) || 1)));
  const id = college.collegeId;
  const none = Promise.resolve([] as never[]);
  const [drafts, followers, following, programmes, upcoming, past, photos, feed, counts] = await Promise.all([
    admin && tab === "home" ? adminDrafts(id) : none,
    followerCount(id),
    isFollowing(id, viewerId),
    tab === "home" || tab === "about" ? programmeNames(id) : Promise.resolve([] as string[]),
    tab === "home" || tab === "events" ? events(id, "upcoming", 12, viewerId) : none,
    tab === "events" ? events(id, "past", 12, viewerId) : none,
    tab === "photos" ? gallery(id) : none,
    tab === "home" ? publishedPosts(id, { kind, q, page, viewerId }) : Promise.resolve({ rows: [], total: 0 }),
    tab === "home" ? kindCounts(id) : Promise.resolve({} as Record<string, number>),
  ]);
  return (
    <CollegePublicView
      college={college} tab={tab} signedIn={Boolean(user)} admin={admin} embedded={embedded} basePath={embedded ? "/org/campus/public" : `/college/${college.slug}`}
      drafts={drafts} followers={followers} following={following} programmes={programmes} upcoming={upcoming} past={past} photos={photos}
      feed={{ ...feed, counts, kind, q, page }}
    />
  );
}
