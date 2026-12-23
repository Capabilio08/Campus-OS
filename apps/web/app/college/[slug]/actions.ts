"use server";

import { revalidatePath } from "next/cache";
import { getAuthedUser } from "@/lib/supabase/auth";
import { campusQueryParams } from "@/lib/campus/db";
import { collegeBySlug } from "@/lib/campus/public-db";

type Result = { ok: boolean; on: boolean; count: number; needsSignIn?: boolean };

/** Follow or unfollow a college's page. Any signed-in person can; the college must have its page public. */
export async function toggleFollowAction(slug: string): Promise<Result> {
  const { user } = await getAuthedUser();
  if (!user) return { ok: false, on: false, count: 0, needsSignIn: true };
  const college = await collegeBySlug(slug);
  if (!college?.isPublic) return { ok: false, on: false, count: 0 };
  const del = await campusQueryParams("delete from campus_ops.page_follows where college_id = $1 and user_id = $2 returning 1", [college.collegeId, user.id]);
  const on = del.length === 0;
  if (on) await campusQueryParams("insert into campus_ops.page_follows (college_id, user_id) values ($1, $2) on conflict do nothing", [college.collegeId, user.id]);
  const n = (await campusQueryParams<{ n: number }>("select count(*)::int n from campus_ops.page_follows where college_id = $1", [college.collegeId]))[0]?.n ?? 0;
  revalidatePath(`/college/${slug}`);
  return { ok: true, on, count: n };
}

/** Like or unlike one published post of a public college page. */
export async function toggleLikeAction(slug: string, postId: string): Promise<Result> {
  const { user } = await getAuthedUser();
  if (!user) return { ok: false, on: false, count: 0, needsSignIn: true };
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return { ok: false, on: false, count: 0 };
  const college = await collegeBySlug(slug);
  if (!college?.isPublic) return { ok: false, on: false, count: 0 };
  const post = await campusQueryParams("select 1 from campus_ops.public_posts where id = $1 and college_id = $2 and status = 'published'", [postId, college.collegeId]);
  if (post.length === 0) return { ok: false, on: false, count: 0 };
  const del = await campusQueryParams("delete from campus_ops.post_likes where post_id = $1 and user_id = $2 returning 1", [postId, user.id]);
  const on = del.length === 0;
  if (on) await campusQueryParams("insert into campus_ops.post_likes (post_id, user_id) values ($1, $2) on conflict do nothing", [postId, user.id]);
  const n = (await campusQueryParams<{ n: number }>("select count(*)::int n from campus_ops.post_likes where post_id = $1", [postId]))[0]?.n ?? 0;
  return { ok: true, on, count: n };
}
