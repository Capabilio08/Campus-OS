import type { Metadata } from "next";
import { CollegePage, type PageQuery } from "@/components/campus/public/CollegePage";
import { collegeBySlug } from "@/lib/campus/public-db";

// Always live: a post made a minute ago must be on the page now, and likes and follows are per person.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }>; searchParams: Promise<PageQuery> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const college = await collegeBySlug((await params).slug);
  if (!college?.isPublic) return { title: "Campus OS" };
  return { title: `${college.name} | Campus OS`, description: college.tagline ?? `Follow ${college.name} for updates, events and achievements.` };
}

export default async function CollegePublicPage({ params, searchParams }: Params) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  return <CollegePage slug={slug} sp={sp} />;
}
