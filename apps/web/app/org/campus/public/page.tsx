import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CollegePage, type PageQuery } from "@/components/campus/public/CollegePage";
import { campusAdmin } from "@/lib/campus/auth";
import { collegeById } from "@/lib/campus/public-db";

export const metadata: Metadata = { title: "Public page — Campus OS" };
export const dynamic = "force-dynamic";

/** The public page shown inside the workspace, so the sidebar and top bar stay. The admin posts and edits right here. */
export default async function PublicPageInWorkspace({ searchParams }: { searchParams: Promise<PageQuery> }) {
  let collegeId: string;
  try {
    ({ collegeId } = await campusAdmin());
  } catch {
    notFound();
  }
  const college = await collegeById(collegeId);
  if (!college) notFound();
  return <CollegePage slug={college.slug} sp={await searchParams} embedded />;
}
