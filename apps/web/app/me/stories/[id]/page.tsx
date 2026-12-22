import Link from "next/link";
import { notFound } from "next/navigation";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { signPaths } from "@/lib/pulse/media";
import { createServiceClient } from "@/lib/supabase/service";

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await currentPerson();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const stories = await campusQueryParams<{ id: string; author_name: string; body: string; tone: string; image_path: string | null; created_at: Date; expires_at: Date }>(
    `select s.id, s.author_name, s.body, s.tone, s.image_path, s.created_at, s.expires_at from social.stories s
      where s.college_id=$1 and s.author_id=$2 and s.expires_at > now() and s.removed_at is null
        and ($2=$3 or exists (select 1 from social.follows f where f.college_id=$1 and f.follower_id=$3 and f.followed_id=$2)) order by s.created_at`, [me.collegeId, id, me.userId]);
  if (!stories.length) notFound();
  const urls = await signPaths(createServiceClient(), stories.map((x) => x.image_path)).catch(() => new Map<string, string>());
  const left = (d: Date) => { const h = Math.max(0, Math.round((d.getTime() - Date.now()) / 3600000)); return h < 1 ? "less than an hour left" : `${h} h left`; };
  return (
    <div className="flex max-w-[520px] flex-col gap-4">
      <Link href="/me" className="self-start font-semibold underline underline-offset-4">← Back to the feed</Link>
      <h1 className="me-h">{stories[0].author_name}’s stories</h1>
      {stories.map((s) => <article key={s.id} className={`st-card st-${s.tone} st-read`} style={s.image_path && urls.get(s.image_path) ? { backgroundImage: `linear-gradient(180deg, rgba(12,16,32,.05), rgba(12,16,32,.6)), url(${urls.get(s.image_path)})`, backgroundSize: "cover", backgroundPosition: "center", color: "#fff" } : undefined}><p>{s.body}</p><small>{left(s.expires_at)}</small></article>)}
    </div>
  );
}
