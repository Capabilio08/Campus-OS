import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { requireUser } from "@/lib/api/require-user";
import { failureResponse, overLimit } from "@/lib/assess/http";
import { findTrack } from "@/lib/languages";
import { loadPracticePasses, practiceFor, recordPracticePass } from "@/lib/languages/practice";
import { publicHtmlChallenge, publicSqlChallenge } from "@/lib/languages/module-proof";
import { judgePage, MAX_PAGE_CHARS } from "@/lib/languages/html-judge";
import { judgeSqlChallenge, MAX_SQL_CHARS } from "@/lib/languages/sql-judge";
import { finishStepIfReady } from "@/lib/languages/step-proof";

export const maxDuration = 120;

const key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,80}$/);
const Get = z.object({ track: key, lesson: key }).strict();
const Post = z.object({ track: key, lesson: key, task: z.number().int().min(0).max(9), action: z.enum(["run", "submit"]), code: z.string().min(1).max(Math.max(MAX_SQL_CHARS, MAX_PAGE_CHARS)) }).strict();

/** A lesson's graded practice tasks as a student may see them (never the reference or the hidden data), and which of them the student has passed. */
export async function GET(request: Request) {
  const auth = await requireUser(await createClient());
  if ("error" in auth) return auth.error;
  const limited = await overLimit(auth.userId, "lesson_practice_get", 60);
  if (limited) return limited;
  try {
    const q = Get.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!q.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    const tasks = practiceFor(q.data.track, q.data.lesson);
    if (tasks.length === 0) return NextResponse.json({ status: "none" });
    const passed = await loadPracticePasses(createServiceClient(), auth.userId, q.data.track, q.data.lesson);
    return NextResponse.json({ status: "ready", tasks: tasks.map((t) => (t.kind === "sql" ? publicSqlChallenge(t) : publicHtmlChallenge(t))), passed });
  } catch (e) {
    return failureResponse(e, "lesson_practice_get");
  }
}

/** "run" shows both results on the visible rows. "submit" checks every hidden dataset and records a pass, which can finish the lesson's step. */
export async function POST(request: Request) {
  const auth = await requireUser(await createClient());
  if ("error" in auth) return auth.error;
  const limited = await overLimit(auth.userId, "lesson_practice_check", 30);
  if (limited) return limited;
  try {
    const body = Post.safeParse(await request.json().catch(() => null));
    if (!body.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    const { track: trackKey, lesson, task, action, code } = body.data;
    const track = findTrack(trackKey);
    const challenge = practiceFor(trackKey, lesson)[task];
    if (!track || !challenge) return NextResponse.json({ error: "That practice task does not exist." }, { status: 404 });
    const result = challenge.kind === "sql" ? await judgeSqlChallenge(challenge, code, action) : judgePage(challenge, code);
    const results = "rows" in result ? result.rows : result.results;
    const note = "note" in result ? result.note : null;
    if (action === "run" || !result.passed) return NextResponse.json({ passed: result.passed, results, note, step: null });
    const service = createServiceClient();
    await recordPracticePass(service, auth.userId, trackKey, lesson, task);
    // a module challenge is extra practice: there is no lesson step to finish
    const isModule = track.modules.some((m) => m.key === lesson);
    const step = isModule ? null : await finishStepIfReady(service, auth.userId, track, lesson);
    return NextResponse.json({ passed: true, results, note, step });
  } catch (e) {
    return failureResponse(e, "lesson_practice_check");
  }
}
