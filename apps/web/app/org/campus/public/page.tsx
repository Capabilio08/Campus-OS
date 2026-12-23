import { notFound, redirect } from "next/navigation";
import { campusAdmin } from "@/lib/campus/auth";
import { collegeById } from "@/lib/campus/public-db";

export const dynamic = "force-dynamic";

/** The public page is managed on the page itself: the admin posts, pins and edits right there. This address just takes them to it. */
export default async function PublicPageAdmin() {
  let collegeId: string;
  try {
    ({ collegeId } = await campusAdmin());
  } catch {
    notFound();
  }
  const college = await collegeById(collegeId);
  if (!college) notFound();
  redirect(`/college/${college.slug}`);
}
