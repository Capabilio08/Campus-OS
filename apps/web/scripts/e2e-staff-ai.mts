// The AI paths of the staff portal, end to end, through the running app, saving real content in the demo college. This one DOES call the model.
//   node --env-file=.env.local --import tsx scripts/e2e-staff-ai.mts
// It signs the demo faculty member in without a password, confirms a subject, writes a module and a teaching kit, takes the module assessment
// (answering from the stored keys, first to fail then to pass), checks the next module unlocks, and asks for recommendations. The generated module,
// kit and assessment stay (they are shared teaching content); the faculty member's attempts and progress are removed afterwards.
import { createServerClient } from "@supabase/ssr";
import { createServiceClient } from "@/lib/supabase/service";

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const admin = createServiceClient() as any;
let pass = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) pass++;
  else failures.push(`${name}: ${detail}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const jar = new Map<string, string>();
const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
const link = await admin.auth.admin.generateLink({ type: "magiclink", email: "faculty.demo@capabilio.test" });
await sb.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" });
const cookie = [...jar].map(([n, v]) => `${n}=${v}`).join("; ");

async function post(path: string, body: unknown) {
  const t = Date.now();
  const res = await fetch(BASE + path, { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => null)) as any;
  return { status: res.status, json, secs: Math.round((Date.now() - t) / 1000) };
}
const get = async (path: string) => {
  const res = await fetch(BASE + path, { headers: { cookie } });
  return { status: res.status, text: await res.text() };
};

const { data: inst } = await admin.from("institutions").select("id").eq("slug", "capabilio-staff-demo-college").single();
const { data: faculty } = await admin.from("institution_memberships").select("id").eq("institution_id", inst.id).eq("role", "faculty").single();
const { data: asg } = await admin.from("teaching_assignments").select("id, course_id").eq("membership_id", faculty.id).eq("status", "active");
const { data: courses } = await admin.from("courses").select("id, title").in("id", asg.map((a: any) => a.course_id));
const ds = asg.find((a: any) => courses.find((c: any) => c.id === a.course_id)?.title === "Data Structures");
const { data: units } = await admin.from("course_units").select("id, unit_no").eq("course_id", ds.course_id).order("unit_no");
const { data: topic } = await admin.from("unit_topics").select("id, text").eq("unit_id", units[0].id).order("sort_order").limit(1).single();

const reset = async () => {
  await admin.from("staff_module_attempts").delete().eq("membership_id", faculty.id);
  await admin.from("staff_unit_module_progress").delete().eq("membership_id", faculty.id);
};
await reset();

let r = await post("/api/staff/subject", { action: "confirm", assignmentId: ds.id });
check("confirm the subject", r.status === 200, `status ${r.status}`);

r = await post("/api/staff/module", { action: "prepare", unitId: units[0].id });
check("write module 1", r.status === 200, `status ${r.status} ${r.json?.error ?? ""} ${r.secs}s`);
let page = await get(`/staff/units/${units[0].id}`);
check("module 1 page shows the module and its assessment", page.text.includes("The concepts, simplified") && page.text.includes("Module assessment"));

r = await post("/api/staff/kit", { action: "prepare", topicId: topic.id });
check(`write the teaching kit for "${topic.text}"`, r.status === 200, `status ${r.status} ${r.json?.error ?? ""} ${r.secs}s`);
for (const [path, marker] of [[`/staff/kit/${topic.id}`, "The lesson, step by step"], [`/staff/kit/${topic.id}/notes`, "Lecture notes"], [`/staff/kit/${topic.id}/slides`, "Slide 1 of"]] as const) {
  page = await get(path);
  check(`${path.replace(topic.id, "[topic]")} shows content`, page.status === 200 && page.text.replace(/<!-- -->/g, "").includes(marker), `status ${page.status}`);
}

r = await post("/api/staff/module-assessment", { action: "start", unitId: units[0].id });
check("start the module assessment", r.status === 200 && r.json?.questions?.length >= 6, `status ${r.status} ${r.json?.error ?? ""} ${r.secs}s, ${r.json?.questions?.length ?? 0} questions`);
if (r.status === 200) {
  check("the questions sent to the browser carry no answers", !JSON.stringify(r.json.questions).includes("correctKey"));
  const { data: asm } = await admin.from("staff_module_assessments").select("questions").eq("unit_id", units[0].id).single();
  const key = new Map<string, string>(asm.questions.map((q: any) => [q.id, q.correctKey]));

  let s = await post("/api/staff/module-assessment", { action: "submit", attemptId: r.json.attemptId, answers: {} });
  check("blank answers do not pass", s.status === 200 && s.json.result.passed === false && s.json.result.percentage === 0, `${s.json?.result?.percentage}%`);
  r = await post("/api/staff/module", { action: "prepare", unitId: units[1].id });
  check("module 2 stays locked after a fail", r.status === 409, `status ${r.status}`);

  r = await post("/api/staff/module-assessment", { action: "start", unitId: units[0].id });
  const answers = Object.fromEntries(r.json.questions.map((q: any) => [q.id, key.get(q.id)!]));
  s = await post("/api/staff/module-assessment", { action: "submit", attemptId: r.json.attemptId, answers });
  check("all correct answers pass, as attempt 2", s.status === 200 && s.json.result.passed === true && s.json.result.attemptNo === 2, `${s.json?.result?.percentage}%, attempt ${s.json?.result?.attemptNo}`);
  check("the result shows explanations", Boolean(s.json?.result?.review?.[0]?.explanation));
  check("the result names the next module", s.json?.result?.nextUnitId === units[1].id);
  s = await post("/api/staff/module-assessment", { action: "submit", attemptId: r.json.attemptId, answers });
  check("the same attempt cannot be submitted twice", s.status === 409, `status ${s.status}`);
  page = await get(`/staff/units/${units[1].id}`);
  check("module 2 is now open", !page.text.includes("This module is locked"));
}

// a branch track module and its assessment, once migration 227 is applied
const trackTable = await admin.from("staff_track_attempts").select("id").limit(1);
if (trackTable.error) console.log("SKIP  branch track module: apply migration 227 first");
else {
  await admin.from("staff_track_attempts").delete().eq("membership_id", faculty.id);
  r = await post("/api/staff/track", { action: "prepare", moduleKey: "cs-cloud-1" });
  check("write a branch track module", r.status === 200, `status ${r.status} ${r.json?.error ?? ""} ${r.secs}s`);
  page = await get("/staff/learning/cs-cloud-1");
  check("the track module page shows it", page.text.includes("The concepts, simplified") && page.text.includes("Module assessment"));
  r = await post("/api/staff/track", { action: "start", moduleKey: "cs-cloud-1" });
  check("start its assessment", r.status === 200 && r.json?.questions?.length >= 6, `status ${r.status} ${r.json?.error ?? ""} ${r.secs}s`);
  if (r.status === 200) {
    const { data: asm } = await admin.from("staff_track_assessments").select("questions").eq("module_key", "cs-cloud-1").single();
    const key = new Map<string, string>(asm.questions.map((q: any) => [q.id, q.correctKey]));
    const s2 = await post("/api/staff/track", { action: "submit", attemptId: r.json.attemptId, answers: Object.fromEntries(r.json.questions.map((q: any) => [q.id, key.get(q.id)!])) });
    check("passing it opens the next module of the track", s2.status === 200 && s2.json.result.passed && s2.json.result.nextUnitId === "cs-cloud-2", `${s2.json?.result?.percentage}%`);
    page = await get("/staff/learning");
    check("Learning shows the skills gained and the score", page.text.includes("Containers") && page.text.includes("Branch module"));
  }
  await admin.from("staff_track_attempts").delete().eq("membership_id", faculty.id);
}

await reset();
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) console.log("\nFAILURES:\n- " + failures.join("\n- "));
process.exit(failures.length ? 1 : 0);
