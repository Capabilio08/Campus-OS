import { z } from "zod";

/** Projects and materials a teacher gives to a class, and what students hand in. Only the teacher of a class may give it work. */
export interface Tx { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> }
export class TeachError extends Error {}
/** `staffId` is the teacher's staff-record id (platform user id); `authId` is their sign-in id, used for files and notifications. */
export interface Teacher { collegeId: string; staffId: string; authId: string; name: string }
export interface Learner { collegeId: string; studentId: string; authId: string; name: string }

const web = z.string().trim().max(300).transform((v) => (v === "" || /^https?:\/\//i.test(v) ? v : `https://${v}`))
  .refine((v) => v === "" || /^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/i.test(v), "Enter a web address like github.com/…");
const uuid = z.string().uuid("Choose from the list");
const day = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Enter a date");

async function teaches(tx: Tx, t: Teacher, sectionId: string): Promise<string | null> {
  const r = (await tx.query<{ id: string }>("select id from acad.offerings where college_id=$1 and faculty_id=$2 and section_id=$3 limit 1", [t.collegeId, t.staffId, sectionId])).rows[0];
  if (!r) throw new TeachError("You can only give work to a class you teach.");
  return r.id;
}

/** Tell every student of a class. */
async function tellClass(tx: Tx, t: Teacher, sectionId: string, kind: "project" | "material", text: string) {
  await tx.query(
    `insert into social.notifications(college_id, user_id, kind, actor_id, actor_name, text)
     select $1, a.id, $2, $3, $4, $5 from acad.section_students x join sis.students s on s.id=x.student_id join auth.users a on lower(a.email)=lower(s.email)
      where x.college_id=$1 and x.section_id=$6 and s.status='active'`, [t.collegeId, kind, t.authId, t.name, text.slice(0, 300), sectionId]);
}

export async function assignProject(tx: Tx, t: Teacher, raw: Record<string, string>): Promise<string> {
  const v = z.object({ sectionId: uuid, title: z.string().trim().min(2, "Give the project a title").max(160), brief: z.string().trim().max(2000), deadline: day }).parse(raw);
  const offering = await teaches(tx, t, v.sectionId);
  const id = (await tx.query<{ id: string }>("insert into teach.projects(college_id, section_id, offering_id, title, brief, deadline_on, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id",
    [t.collegeId, v.sectionId, offering, v.title, v.brief || null, v.deadline || null, t.staffId])).rows[0].id;
  await tellClass(tx, t, v.sectionId, "project", `${t.name} assigned a project: “${v.title}”${v.deadline ? `, due ${v.deadline}` : ""}`);
  return id;
}

export async function shareMaterial(tx: Tx, t: Teacher, raw: Record<string, string>, file?: { path: string; name: string } | null): Promise<string> {
  const v = z.object({ sectionId: uuid, title: z.string().trim().min(2, "Give the material a title").max(160), note: z.string().trim().max(600), link: web }).parse(raw);
  if (!v.link && !file) throw new TeachError("Add a link or attach a file.");
  if (file && !file.path.startsWith(`${t.authId}/material/`)) throw new TeachError("That file does not belong to you.");
  const offering = await teaches(tx, t, v.sectionId);
  const id = (await tx.query<{ id: string }>("insert into teach.materials(college_id, section_id, offering_id, title, note, link, file_path, file_name, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
    [t.collegeId, v.sectionId, offering, v.title, v.note || null, v.link || null, file?.path ?? null, file?.name.slice(0, 120) ?? null, t.staffId])).rows[0].id;
  await tellClass(tx, t, v.sectionId, "material", `${t.name} shared material: “${v.title}”`);
  return id;
}

/** A student hands in work (again, to replace an earlier hand-in until it is graded). */
export async function submitProject(tx: Tx, s: Learner, raw: Record<string, string>): Promise<void> {
  const v = z.object({ projectId: uuid, link: web, note: z.string().trim().max(1000) }).parse(raw);
  if (!v.link && !v.note) throw new TeachError("Add a link or a note about your work.");
  const p = (await tx.query<{ created_by: string; title: string; closed: boolean }>(
    `select p.created_by, p.title, p.closed from teach.projects p join acad.section_students x on x.section_id=p.section_id and x.student_id=$3 where p.id=$2 and p.college_id=$1`, [s.collegeId, v.projectId, s.studentId])).rows[0];
  if (!p) throw new TeachError("That project is not assigned to your class.");
  if (p.closed) throw new TeachError("This project is closed.");
  const done = await tx.query(
    `insert into teach.submissions(project_id, student_id, link, note) values ($1,$2,$3,$4)
     on conflict (project_id, student_id) do update set link=excluded.link, note=excluded.note, submitted_at=now() where teach.submissions.graded_at is null returning project_id`, [v.projectId, s.studentId, v.link || null, v.note || null]);
  if (!done.rows.length) throw new TeachError("This work has been graded, so it can no longer be changed.");
  const teacher = (await tx.query<{ id: string }>("select a.id from platform.users u join auth.users a on lower(a.email)=lower(u.email) where u.id=$1", [p.created_by])).rows[0];
  if (teacher) await tx.query("insert into social.notifications(college_id, user_id, kind, actor_id, actor_name, text) values ($1,$2,'project',$3,$4,$5)", [s.collegeId, teacher.id, s.authId, s.name, `${s.name} submitted “${p.title}”`.slice(0, 300)]);
}

export async function gradeSubmission(tx: Tx, t: Teacher, raw: Record<string, string>): Promise<void> {
  const v = z.object({ projectId: uuid, studentId: uuid, grade: z.coerce.number("Enter a grade from 0 to 100").min(0).max(100), feedback: z.string().trim().max(1000) }).parse(raw);
  const own = (await tx.query<{ title: string }>("select title from teach.projects where id=$1 and college_id=$2 and created_by=$3", [v.projectId, t.collegeId, t.staffId])).rows[0];
  if (!own) throw new TeachError("You can only grade your own projects.");
  const r = await tx.query("update teach.submissions set grade=$3, feedback=$4, graded_at=now() where project_id=$1 and student_id=$2 returning student_id", [v.projectId, v.studentId, v.grade, v.feedback || null]);
  if (!r.rows.length) throw new TeachError("That student has not submitted yet.");
  await tx.query(
    `insert into social.notifications(college_id, user_id, kind, actor_id, actor_name, text)
     select $1, a.id, 'grade', $2, $3, $4 from sis.students s join auth.users a on lower(a.email)=lower(s.email) where s.id=$5`, [t.collegeId, t.authId, t.name, `${t.name} graded “${own.title}”: ${v.grade}/100`, v.studentId]);
}
