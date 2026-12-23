import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { assignProject, gradeSubmission, shareMaterial, submitProject, type Learner, type Teacher, type Tx } from "./teach";

const C = "00000000-0000-4000-8000-000000000001", SEC = "00000000-0000-4000-8000-0000000000a1", OTHER = "00000000-0000-4000-8000-0000000000a2";
const STAFF = "00000000-0000-4000-8000-0000000000b1", AUTH = "00000000-0000-4000-8000-0000000000b2", ST1 = "00000000-0000-4000-8000-0000000000c1", ST1A = "00000000-0000-4000-8000-0000000000c2", ST2 = "00000000-0000-4000-8000-0000000000c3";

it("a teacher gives work only to a class they teach; students submit once graded work is locked", async () => {
  const db = new PGlite();
  await db.exec(`create schema platform; create table platform.colleges(id uuid primary key); insert into platform.colleges values ('${C}');
    create table platform.users(id uuid primary key, email text); insert into platform.users values ('${STAFF}','t@x.in');
    create schema acad; create table acad.offerings(id uuid default gen_random_uuid(), college_id uuid, faculty_id uuid, section_id uuid); create table acad.section_students(college_id uuid, section_id uuid, student_id uuid);
    create schema sis; create table sis.students(id uuid, college_id uuid, email text, status text default 'active'); create schema auth; create table auth.users(id uuid, email text);
    insert into acad.offerings(college_id, faculty_id, section_id) values ('${C}','${STAFF}','${SEC}');
    insert into sis.students(id, college_id, email) values ('${ST1}','${C}','s1@x.in'),('${ST2}','${C}','s2@x.in');
    insert into auth.users values ('${ST1A}','s1@x.in'),('${AUTH}','t@x.in'); insert into acad.section_students values ('${C}','${SEC}','${ST1}'),('${C}','${OTHER}','${ST2}');`);
  for (const f of ["247_campus_social", "248_social_post_kinds", "249_social_follows_stories_mentors", "250_social_tags_notifications", "255_teach_projects_materials"]) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  const tx = db as unknown as Tx;
  const t: Teacher = { collegeId: C, staffId: STAFF, authId: AUTH, name: "Dr Rao" };
  const s1: Learner = { collegeId: C, studentId: ST1, authId: ST1A, name: "Asha" }, s2: Learner = { collegeId: C, studentId: ST2, authId: "00000000-0000-4000-8000-0000000000c4", name: "Bala" };

  await expect(assignProject(tx, t, { sectionId: OTHER, title: "Not mine", brief: "", deadline: "" })).rejects.toThrow(/class you teach/);
  const project = await assignProject(tx, t, { sectionId: SEC, title: "Build a weather app", brief: "Use any API", deadline: "2027-01-15" });
  const inbox = async (u: string) => (await db.query<{ kind: string }>("select kind from social.notifications where user_id=$1 order by created_at", [u])).rows.map((r) => r.kind);
  expect(await inbox(ST1A)).toEqual(["project"]);
  await expect(shareMaterial(tx, t, { sectionId: SEC, title: "Notes", note: "", link: "" })).rejects.toThrow(/link or attach/);
  await expect(shareMaterial(tx, t, { sectionId: SEC, title: "Notes", note: "", link: "" }, { path: "someone-else/material/x.pdf", name: "x.pdf" })).rejects.toThrow(/does not belong/);
  await shareMaterial(tx, t, { sectionId: SEC, title: "Unit 1 slides", note: "", link: "drive.google.com/x" });
  expect((await db.query<{ link: string }>("select link from teach.materials")).rows[0].link).toBe("https://drive.google.com/x");
  expect(await inbox(ST1A)).toEqual(["project", "material"]);

  await expect(submitProject(tx, s2, { projectId: project, link: "", note: "hi" })).rejects.toThrow(/not assigned to your class/);
  await expect(submitProject(tx, s1, { projectId: project, link: "", note: "" })).rejects.toThrow(/link or a note/);
  await submitProject(tx, s1, { projectId: project, link: "github.com/asha/weather", note: "done" });
  await submitProject(tx, s1, { projectId: project, link: "github.com/asha/weather2", note: "fixed" }); // may be replaced until graded
  expect((await db.query<{ n: number }>("select count(*)::int n from teach.submissions")).rows[0].n).toBe(1);
  expect(await inbox(AUTH)).toEqual(["project", "project"]); // the teacher is told of each hand-in, including a replacement

  await expect(gradeSubmission(tx, { ...t, staffId: "00000000-0000-4000-8000-0000000000ff" }, { projectId: project, studentId: ST1, grade: "80", feedback: "" })).rejects.toThrow(/your own projects/);
  await expect(gradeSubmission(tx, t, { projectId: project, studentId: ST1, grade: "180", feedback: "" })).rejects.toThrow();
  await gradeSubmission(tx, t, { projectId: project, studentId: ST1, grade: "86", feedback: "Nice UI" });
  expect((await inbox(ST1A)).at(-1)).toBe("grade");
  await expect(submitProject(tx, s1, { projectId: project, link: "github.com/asha/late", note: "x" })).rejects.toThrow(/graded/);
});
