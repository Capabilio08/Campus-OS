// DEMO DATA, NOT REAL. Creates (or refreshes) "Capabilio Staff Demo College" with a published CSE curriculum (2 subjects),
// one HOD and one faculty login, so the /staff portal can be walked through. Every account is @capabilio.test.
// Re-running is safe: the college, curriculum and accounts are found by name/email and reused; passwords are reset.
//   node --env-file=.env.local --import tsx scripts/seed-staff-demo.mts
// The password is STAFF_DEMO_PASSWORD when set, otherwise generated and printed once.
import { randomBytes } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

const COLLEGE = "Capabilio Staff Demo College";
const SLUG = "capabilio-staff-demo-college";
const BRANCH = "Computer Science and Engineering (CSE)";
const password = process.env.STAFF_DEMO_PASSWORD || randomBytes(9).toString("base64url") + "!9a";
const db = createServiceClient() as any;

const PEOPLE = [
  { email: "hod.demo@capabilio.test", name: "Dr. Meera Rao (HOD, demo)", role: "hod" },
  { email: "faculty.demo@capabilio.test", name: "Prof. Arjun Nair (Faculty, demo)", role: "faculty" },
  // an admin role, so the leadership views (Faculty page, monthly report, learning rules) can be tried; admins have no branch
  { email: "principal.demo@capabilio.test", name: "Dr. Kavita Menon (Principal, demo)", role: "principal" },
] as const;

const COURSES = [
  {
    year: 2, semester: 1, code: "DEMO-DS201", title: "Data Structures",
    units: [
      ["Arrays, linked lists and complexity", ["Big-O analysis", "Singly and doubly linked lists", "Array vs linked list trade-offs"]],
      ["Stacks and queues", ["Stack applications", "Circular and priority queues", "Expression evaluation"]],
      ["Trees and binary search trees", ["Tree traversals", "BST insert and delete", "AVL rotations"]],
      ["Graphs", ["BFS and DFS", "Shortest paths", "Minimum spanning trees"]],
    ],
  },
  {
    year: 2, semester: 2, code: "DEMO-DB202", title: "Database Management Systems",
    units: [
      ["Relational model and SQL", ["Keys and constraints", "Joins", "Aggregation and subqueries"]],
      ["Normalisation", ["Functional dependencies", "1NF to BCNF", "Lossless decomposition"]],
      ["Transactions and concurrency", ["ACID", "Serializability", "Locking and deadlock"]],
    ],
  },
] as const;

const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
async function ensureUser(email: string, name: string): Promise<string> {
  const have = list?.users?.find((u: { email?: string }) => u.email === email);
  if (have) {
    await db.auth.admin.updateUserById(have.id, { password, email_confirm: true, user_metadata: { full_name: name } });
    return have.id as string;
  }
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  return data.user.id as string;
}

// college
let { data: inst } = await db.from("institutions").select("id").eq("slug", SLUG).maybeSingle();
if (!inst) {
  const made = await db.from("institutions").insert({ name: COLLEGE, slug: SLUG, org_type: "institution" }).select("id").single();
  if (made.error) throw made.error;
  inst = made.data;
}

// people + memberships
const members: Record<string, string> = {};
for (const p of PEOPLE) {
  const userId = await ensureUser(p.email, p.name);
  // the login routes by profiles.primary_role, not by the membership: left at its default ("student") this account lands on the student assessment
  const prof = await db.from("profiles").update({ full_name: p.name, primary_role: p.role }).eq("id", userId);
  if (prof.error) throw prof.error;
  const row = { institution_id: inst.id, user_id: userId, role: p.role, status: "active", branch: p.role === "principal" ? null : BRANCH };
  const { data: have } = await db.from("institution_memberships").select("id").eq("user_id", userId).eq("institution_id", inst.id).maybeSingle();
  const out = have ? await db.from("institution_memberships").update(row).eq("id", have.id).select("id").single() : await db.from("institution_memberships").insert(row).select("id").single();
  if (out.error) throw out.error;
  members[p.role] = out.data.id;
  // a principal membership starts as pending (it needs the operator's approval); for the demo college the operator is this script
  if (p.role === "principal") await db.from("institution_memberships").update({ status: "active" }).eq("id", out.data.id);
}

// curriculum: draft -> confirmed -> published through the real function
const { data: existing } = await db.from("curriculum_imports").select("id, status").eq("institution_id", inst.id).eq("branch", BRANCH).eq("regulation", "DEMO-R1").is("deleted_at", null).maybeSingle(); // only its own made-up one: the demo may also hold a real curriculum
if (!existing || existing.status === "DRAFT") {
  // a draft left half-built by an earlier run is rebuilt in place; a published one is left alone
  const imp = existing
    ? { data: existing, error: null }
    : await db.from("curriculum_imports").insert({ institution_id: inst.id, branch: BRANCH, program: "B.Tech", regulation: "DEMO-R1", status: "DRAFT" }).select("id").single();
  if (imp.error) throw imp.error;
  if (existing) await db.from("courses").delete().eq("import_id", existing.id);
  let order = 0;
  for (const c of COURSES) {
    const course = await db.from("courses").insert({ import_id: imp.data.id, year: c.year, semester: c.semester, course_code: c.code, title: c.title, credits: 4, sort_order: order++ }).select("id").single();
    if (course.error) throw course.error;
    let unitNo = 1;
    for (const [title, topics] of c.units) {
      const unit = await db.from("course_units").insert({ course_id: course.data.id, unit_no: unitNo++, title, hours: 10 }).select("id").single();
      if (unit.error) throw unit.error;
      const t = await db.from("unit_topics").insert(topics.map((text, i) => ({ unit_id: unit.data.id, course_id: course.data.id, text, sort_order: i })));
      if (t.error) throw t.error;
    }
  }
  for (const status of ["EXTRACTED", "UNDER_REVIEW", "CONFIRMED"]) {
    const s = await db.from("curriculum_imports").update({ status }).eq("id", imp.data.id);
    if (s.error) throw s.error;
  }
  const pub = await db.rpc("publish_curriculum_import", { p_import_id: imp.data.id, p_user_id: null });
  if (pub.error) throw pub.error;
}

console.log(`\nCollege: ${COLLEGE}\nPassword (both accounts): ${password}`);
for (const p of PEOPLE) console.log(`  ${p.role.padEnd(8)} ${p.email}`);
