import { collegeBySlug, publishedPosts } from "@/lib/campus/public-db";
import { excerpt } from "@/lib/campus/public-page";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The same posts as a feed, so anyone can follow the college in a reader app. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const college = await collegeBySlug((await params).slug);
  if (!college?.isPublic) return new Response("Not found", { status: 404 });
  const origin = new URL(req.url).origin;
  const { rows } = await publishedPosts(college.collegeId, {});
  const items = rows.map((p) => `<item><title>${esc(p.title)}</title><link>${origin}/college/${college.slug}/p/${p.id}</link><guid isPermaLink="true">${origin}/college/${college.slug}/p/${p.id}</guid><category>${esc(p.kind)}</category><pubDate>${new Date(p.publishedAt ?? Date.now()).toUTCString()}</pubDate><description>${esc(excerpt(p.body, 400))}</description></item>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${esc(college.name)}</title><link>${origin}/college/${college.slug}</link><description>${esc(college.tagline ?? `Notices and updates from ${college.name}`)}</description><language>en-in</language>${items}</channel></rss>`;
  return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=300" } });
}
