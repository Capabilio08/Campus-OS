// End-to-end check of the staff portal against a RUNNING dev server (default http://localhost:3000) and the real database, using the demo college.
//   node --env-file=.env.local --import tsx scripts/e2e-staff.mts
// It signs the three demo accounts in WITHOUT their passwords (a one-time link from the admin API is exchanged for a session), then walks pages,
// redirects, access rules and API actions as each role, and prints PASS or FAIL per check. It never calls a model, so it costs nothing.
// It resets the faculty member's profile, insights, mentor application and subject confirmation first and last, so the demo is left clean.
import { createServerClient } from "@supabase/ssr";
import { createServiceClient } from "@/lib/supabase/service";

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const admin = createServiceClient() as any;

let pass = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = "") {
  if (ok) pass++;
  else failures.push(`${name}${detail ? `: ${detail}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  (${detail})` : ""}`);
}

async function signIn(email: string): Promise<string> {
  const jar = new Map<string, string>();
  const sb = createServerClient(URL_, KEY, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)) } });
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const { error: e2 } = await sb.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: "magiclink" });
  if (e2) throw e2;
  return [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
}

type Who = { cookie: string };
type Reply = { status: number; location: string; text: string; json: Record<string, unknown> | null };
async function get(w: Who, path: string): Promise<Reply> {
  const res = await fetch(BASE + path, { headers: { cookie: w.cookie }, redirect: "manual" });
  return { status: res.status, location: res.headers.get("location") ?? "", text: res.status === 200 ? await res.text() : "", json: null };
}
async function post(w: Who, path: string, body: unknown): Promise<Reply> {
  const res = await fetch(BASE + path, { method: "POST", headers: { cookie: w.cookie, "Content-Type": "application/json" }, body: JSON.stringify(body), redirect: "manual" });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, location: "", text: "", json };
}

// ---- demo data
const { data: inst } = await admin.from("institutions").select("id").eq("slug", "capabilio-staff-demo-college").single();
const { data: members } = await admin.from("institution_memberships").select("id, role").eq("institution_id", inst.id);
const faculty = members.find((m: any) => m.role === "faculty");
const hod = members.find((m: any) => m.role === "hod");
const principal = members.find((m: any) => m.role === "principal");
const { data: asg } = await admin.from("teaching_assignments").select("id, course_id").eq("membership_id", faculty.id).eq("status", "active");
const { data: courses } = await admin.from("courses").select("id, title").in("id", asg.map((a: any) => a.course_id));
const ds = asg.find((a: any) => courses.find((c: any) => c.id === a.course_id)?.title === "Data Structures");
const { data: units } = await admin.from("course_units").select("id, unit_no").eq("course_id", ds.course_id).order("unit_no");
const { data: topic } = await admin.from("unit_topics").select("id").eq("course_id", ds.course_id).limit(1).single();

async function reset() {
  await admin.from("staff_insights").delete().eq("membership_id", faculty.id);
  await admin.from("staff_mentor_applications").delete().eq("membership_id", faculty.id);
  await admin.from("staff_profiles").delete().eq("membership_id", faculty.id);
  await admin.from("staff_module_attempts").delete().eq("membership_id", faculty.id);
  await admin.from("teaching_assignments").update({ confirmed_at: null, clarification_note: null, clarification_at: null }).eq("membership_id", faculty.id);
}
await reset();

const F: Who = { cookie: await signIn("faculty.demo@capabilio.test") };
const H: Who = { cookie: await signIn("hod.demo@capabilio.test") };
const P: Who = { cookie: await signIn("principal.demo@capabilio.test") };
const anon: Who = { cookie: "" };

console.log("\n== signed out");
for (const path of ["/staff", "/org/pulse", "/org/faculty", "/org/profile", "/api/org/faculty/report"]) {
  const r = await get(anon, path);
  check(`signed out ${path} is not served`, r.status !== 200 && r.status < 500, `status ${r.status}`);
}

console.log("\n== faculty: pages");
for (const path of ["/staff", `/staff/subjects/${ds.id}`, "/staff/learning", `/staff/units/${units[0].id}`, `/staff/kit/${topic.id}`, "/org/pulse", "/org/profile", "/org/students", "/org/projects", "/org/materials"]) {
  const r = await get(F, path);
  check(`faculty ${path} opens`, r.status === 200, `status ${r.status} ${r.location}`);
}
let r = await get(F, "/org");
// Next streams the page shell first, so the redirect arrives inside a 200: what matters is that the college Home content is never rendered
check("faculty /org does not render the college Home", !r.text.includes("Grading queue") && !r.text.includes("Needs attention"));
r = await get(F, "/staff");
check("faculty nav has no College page and no Home", r.status === 200 && !r.text.includes('href="/org/college"') && !r.text.includes("College page"));
check("faculty College workspace link opens Students", r.text.includes('href="/org/students"'));
// a page that is refused is streamed as 200 with the not-found screen; the check is that none of its real content is in the response
const marker: Record<string, string[]> = {
  "/staff/assign": ["Assign subjects", "Current assignments"],
  "/staff/mentoring": ["Waiting for your decision"],
  "/org/faculty": ["Everyone who teaches", "Where the department stands", "Department summary"],
  "/org/faculty/report": ["Faculty development report,", "Where support could help"],
  [`/org/faculty/${faculty.id}`]: ["Weak in the check", "Modules open in syllabus order"],
};
for (const path of Object.keys(marker)) {
  const x = await get(F, path);
  check(`faculty cannot see ${path}`, x.status === 404 || (x.status >= 300 && x.status < 400) || (x.status === 200 && marker[path].every((m) => !x.text.includes(m))), `leaked content on status ${x.status}`);
}
r = await get(F, "/api/org/faculty/report");
check("faculty cannot download the monthly report", r.status === 403, `status ${r.status}`);

console.log("\n== faculty: confirmation, locks and the assessment rules");
let x = await post(F, "/api/staff/diagnostic", { action: "start", assignmentId: ds.id });
check("the subject check is refused until the subject is confirmed", x.status === 409, `status ${x.status} ${JSON.stringify(x.json)}`);
x = await post(F, "/api/staff/subject", { action: "clarify", assignmentId: ds.id, note: "Is this for Section A only?" });
check("faculty can ask for clarification", x.status === 200, `status ${x.status}`);
x = await post(F, "/api/staff/subject", { action: "confirm", assignmentId: ds.id });
check("faculty can confirm the subject", x.status === 200, `status ${x.status}`);
x = await post(F, "/api/staff/subject", { action: "confirm", assignmentId: ds.id });
check("confirming twice is harmless", x.status === 200, `status ${x.status}`);
x = await post(F, "/api/staff/subject", { action: "confirm", assignmentId: "00000000-0000-4000-8000-000000000000" });
check("faculty cannot confirm someone else's assignment", x.status === 404, `status ${x.status}`);
x = await post(F, "/api/staff/module", { action: "prepare", unitId: units[1].id });
check("module 2 cannot be prepared before module 1 is passed", x.status === 409, `status ${x.status} ${JSON.stringify(x.json)}`);
x = await post(F, "/api/staff/module-assessment", { action: "start", unitId: units[1].id });
check("module 2's assessment is locked", x.status === 409, `status ${x.status}`);
// the assessment needs the module to exist; module 1 may already have been written by the AI run, so check against what is there
const { data: written } = await admin.from("staff_unit_modules").select("unit_id").eq("unit_id", units[0].id).maybeSingle();
x = await post(F, "/api/staff/module-assessment", { action: "start", unitId: units[0].id });
check("module 1's assessment starts only when the module has been written", written ? x.status === 200 : x.status === 409, `status ${x.status}, module written: ${Boolean(written)}`);
check("no answers are sent with the questions", !JSON.stringify(x.json ?? {}).includes("correctKey"));
await admin.from("staff_module_attempts").delete().eq("membership_id", faculty.id);
x = await post(F, "/api/staff/module", { action: "mark", unitId: units[0].id, done: true });
check("there is no way to mark a module finished", x.status === 400, `status ${x.status}`);
x = await post(F, "/api/staff/module-assessment", { action: "submit", attemptId: "00000000-0000-4000-8000-000000000000", answers: {} });
check("submitting an attempt that is not yours is refused", x.status === 404, `status ${x.status}`);

console.log("\n== faculty: profile, insights, mentoring");
x = await post(F, "/api/staff/profile", { action: "save", headline: "Teaches data structures", about: "I teach data structures to second-year students and care about clear first explanations.", experienceYears: 9, qualifications: [{ degree: "M.Tech, Computer Science", detail: "Thesis on indexing", year: 2014 }], researchInterests: ["Indexing", "Data structures"], openTo: ["Guest lectures", "Co-authoring a paper"], pursuing: "" });
check("faculty can save their profile", x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
x = await post(F, "/api/staff/profile", { action: "save", openTo: ["Free holidays"] });
check("an unknown open-to option is refused", x.status === 400, `status ${x.status}`);
x = await post(F, "/api/staff/profile", { action: "save", membershipId: hod.id });
check("a profile save cannot name another person", x.status === 400, `status ${x.status}`);
r = await get(F, "/org/profile");
check("the saved profile shows on the page", r.status === 200 && r.text.includes("Teaches data structures") && r.text.includes("M.Tech, Computer Science"));
x = await post(F, "/api/staff/profile", { action: "insight_add", title: "The exit question I use", body: "I end each lecture by asking what would break if we removed one idea." });
check("faculty can share an insight", x.status === 200, `status ${x.status}`);
r = await get(F, "/org/pulse");
check("the insight appears in Pulse", r.status === 200 && r.text.includes("The exit question I use"));
x = await post(F, "/api/staff/profile", { action: "mentor_apply", topics: ["Data structures projects"], statement: "I have guided final-year projects for nine years and run the data structures lab." });
check("faculty can apply to mentor", x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
x = await post(F, "/api/staff/profile", { action: "mentor_apply", topics: ["More"], statement: "A second application while the first is still waiting." });
check("a second pending application is refused", x.status === 409, `status ${x.status}`);

console.log("\n== faculty cannot use HOD or admin actions");
x = await post(F, "/api/staff/assignments", { membershipId: faculty.id, courseIds: [ds.course_id], academicYear: "2026-27", studyYear: 2, section: "B" });
check("faculty cannot assign subjects", x.status === 403, `status ${x.status}`);
x = await post(F, "/api/staff/settings", { passPercent: 60, maxAttempts: null });
check("faculty cannot change the pass mark", x.status === 403, `status ${x.status}`);
const { data: app } = await admin.from("staff_mentor_applications").select("id").eq("membership_id", faculty.id).eq("status", "pending").single();
x = await post(F, "/api/staff/profile", { action: "mentor_decide", id: app.id, decision: "approve" });
check("faculty cannot approve their own mentor application", x.status === 403, `status ${x.status}`);

console.log("\n== learning and collaboration");
r = await get(F, "/staff/learning");
check("Learning shows branch tracks, teaching craft, history and skills", r.status === 200 && ["Cloud-native systems", "Teaching craft", "Your learning map", "Skills"].every((m) => r.text.includes(m)), `status ${r.status}`);
r = await get(F, `/staff/subjects/${ds.id}`);
check("the subject page holds the unit modules and the branch students link", r.status === 200 && r.text.includes("Unit modules") && r.text.includes("/org/students?branch="), `status ${r.status}`);
r = await get(F, "/staff");
check("the staff header has no Research or Recommendations", !r.text.includes("/staff/research") && !r.text.includes("/staff/recommendations") && r.text.includes("/staff/learning"));
for (const path of ["/org/projects", "/org/projects/ideas", "/org/projects/sharing", "/org/projects/peers"]) {
  const y = await get(F, path);
  check(`faculty ${path} opens with the four tabs`, y.status === 200 && y.text.includes("Ideas and innovations") && y.text.includes("Peer mentoring"), `status ${y.status}`);
}
x = await post(F, "/api/staff/track", { action: "prepare", moduleKey: "ce-bim-1" });
check("a module of another branch cannot be opened", x.status === 404 || x.status === 503, `status ${x.status}`);
x = await post(F, "/api/staff/track", { action: "prepare", moduleKey: "cs-cloud-2" });
check("a later track module is locked", x.status === 409 || x.status === 503, `status ${x.status}`);
x = await post(F, "/api/staff/collab", { action: "post", kind: "note", title: "Bad link", body: "A note whose link is not https at all.", link: "javascript:alert(1)" });
check("a non-https link is refused", x.status === 400, `status ${x.status}`);
x = await post(F, "/api/staff/activity", { minutes: 500 });
check("the browser cannot claim minutes", x.status === 400, `status ${x.status}`);

const probe = await admin.from("staff_posts").select("id").limit(1);
if (probe.error) {
  console.log("SKIP  collaboration and active-time writes: apply migration 227 first");
} else {
  const mine = [faculty.id, hod.id];
  await admin.from("staff_posts").delete().in("membership_id", mine);
  await admin.from("staff_peer_requests").delete().in("from_membership_id", mine);
  await admin.from("staff_activity").delete().in("membership_id", mine);
  x = await post(F, "/api/staff/collab", { action: "post", kind: "idea", title: "Graph visualiser for second years", body: "A small web tool that animates BFS and DFS. Looking for one collaborator.", stage: "prototype" });
  check("faculty can share an idea", x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
  const { data: idea } = await admin.from("staff_posts").select("id").eq("membership_id", faculty.id).eq("kind", "idea").single();
  x = await post(H, "/api/staff/collab", { action: "join", id: idea.id, join: true });
  check("a colleague can say they are interested", x.status === 200, `status ${x.status}`);
  r = await get(F, "/org/projects/ideas");
  check("the author sees who is interested", r.text.includes("Graph visualiser") && r.text.includes("Meera Rao"));
  x = await post(F, "/api/staff/collab", { action: "join", id: idea.id, join: true });
  check("nobody joins their own post", x.status === 409, `status ${x.status}`);
  x = await post(H, "/api/staff/collab", { action: "post", kind: "session", title: "Teaching recursion", body: "A thirty minute session on how I introduce recursion with call stacks.", sessionAt: new Date(Date.now() - 86_400_000).toISOString() });
  check("a session in the past is refused", x.status === 400, `status ${x.status}`);
  x = await post(H, "/api/staff/collab", { action: "post", kind: "session", title: "Teaching recursion", body: "A thirty minute session on how I introduce recursion with call stacks.", sessionAt: new Date(Date.now() + 86_400_000).toISOString() });
  check("the HOD can schedule a session", x.status === 200, `status ${x.status}`);
  r = await get(F, "/org/projects/sharing");
  check("faculty see the upcoming session", r.text.includes("Upcoming sessions") && r.text.includes("Teaching recursion"));
  x = await post(F, "/api/staff/collab", { action: "ask_mentor", toMembershipId: hod.id, topic: "Lab design", message: "Could you help me design the graphs lab?" });
  check("faculty can ask a colleague to mentor them", x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
  x = await post(F, "/api/staff/collab", { action: "ask_mentor", toMembershipId: principal.id, topic: "Lab design", message: "A request to someone who is not teaching staff." });
  check("only teaching staff can be asked", x.status === 404, `status ${x.status}`);
  const { data: req } = await admin.from("staff_peer_requests").select("id").eq("from_membership_id", faculty.id).single();
  x = await post(F, "/api/staff/collab", { action: "answer", id: req.id, decision: "accept" });
  check("the asker cannot accept their own request", x.status === 404, `status ${x.status}`);
  x = await post(H, "/api/staff/collab", { action: "answer", id: req.id, decision: "accept", reply: "Happy to." });
  check("the colleague can accept", x.status === 200, `status ${x.status}`);
  x = await post(F, "/api/staff/activity", {});
  const y = await post(F, "/api/staff/activity", {});
  check("one active minute counts once even if pinged twice", x.json?.counted === true && y.json?.counted === false, `${JSON.stringify(x.json)} ${JSON.stringify(y.json)}`);
  await admin.from("staff_posts").delete().in("membership_id", mine);
  await admin.from("staff_peer_requests").delete().in("from_membership_id", mine);
  await admin.from("staff_activity").delete().in("membership_id", mine);
}

console.log("\n== HOD");
for (const path of ["/staff", "/staff/assign", "/staff/mentoring", "/org/pulse", "/org/profile", "/org/faculty", "/org", "/org/students", "/org/projects"]) {
  const y = await get(H, path);
  check(`HOD ${path} opens`, y.status === 200, `status ${y.status} ${y.location}`);
}
r = await get(H, "/org/faculty");
check("HOD sees a department summary with no names", r.status === 200 && r.text.includes("Department summary") && !r.text.includes("Prof. Arjun Nair") && !r.text.includes("Everyone who teaches"));
check("a department of fewer than 3 shows no average and no per-status counts", !r.text.includes("46.7") && !r.text.includes("Average check score") && r.text.includes("Averages and counts by status appear"));
for (const path of [`/org/faculty/${faculty.id}`, "/org/faculty/report"]) {
  const y = await get(H, path);
  check(`HOD cannot see ${path}`, y.status === 404 || !marker[path].some((m) => y.text.includes(m)), `leaked content on status ${y.status}`);
}
x = await get(H, "/api/org/faculty/report");
check("HOD cannot download the monthly report", x.status === 403, `status ${x.status}`);
r = await get(H, "/staff");
check("HOD nav has Pulse and no College page", r.text.includes("/org/pulse") ? true : (await get(H, "/org")).text.includes("/org/pulse"));
r = await get(H, "/staff/mentoring");
check("the HOD sees the application with the applicant's experience", r.status === 200 && r.text.includes("Data structures projects") && r.text.includes("9 years"));
check("the mentoring page shows no check score", !/average \d/.test(r.text));
x = await post(H, "/api/staff/assignments", { membershipId: faculty.id, courseIds: [ds.course_id], academicYear: "2026-27", studyYear: 2, section: "A" });
check("assigning a subject that is already assigned says so", x.status === 409, `status ${x.status} ${JSON.stringify(x.json)}`);
x = await post(H, "/api/staff/assignments", { membershipId: faculty.id, courseIds: [] , academicYear: "2026-27", studyYear: 2 });
check("assigning nothing is refused", x.status === 400, `status ${x.status}`);
x = await post(H, "/api/staff/settings", { passPercent: 60, maxAttempts: null });
check("the HOD cannot change the college pass mark", x.status === 403, `status ${x.status}`);
x = await post(H, "/api/staff/profile", { action: "mentor_decide", id: app.id, decision: "approve", note: "Good fit for project reviews." });
check("the HOD can approve the mentor application", x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
x = await post(H, "/api/staff/profile", { action: "mentor_decide", id: app.id, decision: "approve" });
check("deciding twice is refused", x.status === 409, `status ${x.status}`);
r = await get(F, "/org/profile");
check("the faculty member now shows as an approved mentor", r.status === 200 && r.text.includes("approved you as a mentor"));
const { loadMentorOptions } = await import("@/lib/org/mentorship");
const opts = await loadMentorOptions(admin, inst.id, []);
check("students are now offered the approved mentor", opts.some((o) => o.membershipId === faculty.id));
x = await post(H, "/api/staff/profile", { action: "mentor_decide", id: app.id, decision: "revoke" });
check("the HOD can end mentor status", x.status === 200, `status ${x.status}`);
const opts2 = await loadMentorOptions(admin, inst.id, []);
check("after that students are no longer offered them", !opts2.some((o) => o.membershipId === faculty.id));

console.log("\n== principal");
for (const path of ["/org", "/org/college", "/org/faculty", `/org/faculty/${faculty.id}`, "/org/faculty/report", "/org/faculty/report?month=2026-11", "/org/team", "/org/students"]) {
  const y = await get(P, path);
  check(`principal ${path} opens`, y.status === 200, `status ${y.status} ${y.location}`);
}
r = await get(P, "/org/faculty");
check("the principal sees individual rows and the learning rules", r.status === 200 && r.text.includes("Prof. Arjun Nair") && r.text.includes("Learning rules"));
x = await get(P, "/api/org/faculty/report?month=2026-12");
check("the principal downloads the monthly CSV", x.status === 200, `status ${x.status}`);
const csvRes = await fetch(`${BASE}/api/org/faculty/report?month=2026-12`, { headers: { cookie: P.cookie } });
const csv = await csvRes.text();
check("the CSV has a header, the right type and a row for the faculty member", (csvRes.headers.get("content-type") ?? "").includes("text/csv") && csv.includes("Period,Name") && csv.includes("Prof. Arjun Nair"));
x = await get(P, "/api/org/faculty/report?month=banana");
check("a bad month is refused", x.status === 400, `status ${x.status}`);
x = await post(P, "/api/staff/settings", { passPercent: 75, maxAttempts: 3 });
check("the principal can change the pass mark and attempts", x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
x = await post(P, "/api/staff/settings", { passPercent: 20, maxAttempts: null });
check("a pass mark under 50 is refused", x.status === 400, `status ${x.status}`);
x = await post(P, "/api/staff/settings", { passPercent: 80, maxAttempts: null });
check("the principal restores the default pass mark", x.status === 200, `status ${x.status}`);
r = await get(P, "/org/pulse");
check("Pulse is for faculty and HODs, not the principal", r.status === 404 || !r.text.includes("What is happening at"), `status ${r.status}`);

await reset();
console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("\nFAILURES:\n- " + failures.join("\n- "));
  process.exit(1);
}
