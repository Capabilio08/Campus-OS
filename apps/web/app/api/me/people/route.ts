import { NextResponse } from "next/server";
import { tryPerson } from "@/lib/campus/api-person";
import { campusQueryParams } from "@/lib/campus/db";

/** Type-ahead for tagging: people at the same college (active students and staff) whose accounts can receive a notification. */
export async function GET(req: Request) {
  const me = await tryPerson();
  if (!me) return NextResponse.json({ results: [] }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/[%_]/g, "").slice(0, 40);
  if (q.length < 2) return NextResponse.json({ results: [] });
  const results = await campusQueryParams<{ id: string; name: string; sub: string }>(
    `select d.auth_id id, d.full_name name, d.sub from social.directory d where d.college_id=$1 and d.active and d.auth_id<>$2 and d.full_name ilike $3 order by 2 limit 8`, [me.collegeId, me.userId, `%${q}%`]);
  return NextResponse.json({ results });
}
