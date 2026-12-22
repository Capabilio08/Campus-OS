import { NextResponse } from "next/server";
import { z } from "zod";
import { tryPerson } from "@/lib/campus/api-person";
import { campusQueryParams } from "@/lib/campus/db";

/** The signed-in person's unread notifications, newest first. */
export async function GET() {
  const me = await tryPerson();
  if (!me) return NextResponse.json({ items: [], unread: 0 }, { status: 401 });
  const [items, [{ unread }]] = await Promise.all([
    campusQueryParams<{ id: string; kind: string; text: string; post_id: string | null; created_at: string }>("select id, kind, text, post_id, created_at from social.notifications where user_id=$1 and college_id=$2 and read_at is null order by created_at desc limit 8", [me.userId, me.collegeId]),
    campusQueryParams<{ unread: number }>("select count(*)::int unread from social.notifications where user_id=$1 and college_id=$2 and read_at is null", [me.userId, me.collegeId]),
  ]);
  return NextResponse.json({ items, unread });
}

/** { id } marks one read; { all: true } marks everything read. Only ever the caller's own. */
export async function POST(req: Request) {
  const me = await tryPerson();
  if (!me) return NextResponse.json({ ok: false }, { status: 401 });
  const body = z.object({ id: z.string().uuid().optional(), all: z.boolean().optional() }).safeParse(await req.json().catch(() => ({})));
  if (!body.success) return NextResponse.json({ ok: false }, { status: 400 });
  await campusQueryParams("update social.notifications set read_at=now() where user_id=$1 and college_id=$2 and read_at is null and ($3::uuid is null or id=$3)", [me.userId, me.collegeId, body.data.all ? null : body.data.id ?? "00000000-0000-0000-0000-000000000000"]);
  return NextResponse.json({ ok: true });
}
