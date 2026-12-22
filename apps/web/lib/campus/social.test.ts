import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { answerMentorRequest, createStory, offerMentoring, requestMentor, setFollow, addComment, createGroup, createPost, joinGroup, openConversation, removePost, reportPost, sendMessage, toggleLike, type Me, type Tx } from "./social";

const C = "00000000-0000-4000-8000-000000000001", A = "00000000-0000-4000-8000-0000000000a1", B = "00000000-0000-4000-8000-0000000000b2", ADM = "00000000-0000-4000-8000-0000000000c3";
const me = (userId: string, name: string, isAdmin = false): Me => ({ userId, collegeId: C, name, kind: "student", isAdmin });

it("posts, groups, messages and moderation follow the rules", async () => {
  const db = new PGlite();
  await db.exec(`create schema platform; create table platform.colleges(id uuid primary key); insert into platform.colleges values ('${C}');
    create table platform.roles(id uuid primary key default gen_random_uuid(), code text); create table platform.memberships(user_id uuid, college_id uuid, role_id uuid, status text default 'active');
    create table platform.users(id uuid primary key, full_name text, email text);
    create schema sis; create table sis.students(college_id uuid, email text, full_name text, program_id uuid, status text default 'active'); create schema acad; create table acad.programs(id uuid primary key, name text, stream text);
    create schema hr; create table hr.staff(user_id uuid, college_id uuid, designation text);
    create schema auth; create table auth.users(id uuid, email text);
    insert into acad.programs values ('00000000-0000-4000-8000-0000000000e1','CSE','CSE');
    insert into platform.roles(id, code) values ('00000000-0000-4000-8000-0000000000f1','principal_admin');
    insert into platform.users values ('00000000-0000-4000-8000-0000000000aa','Office','office@x.in');
    insert into platform.memberships(user_id, college_id, role_id) values ('00000000-0000-4000-8000-0000000000aa','${C}','00000000-0000-4000-8000-0000000000f1');
    insert into auth.users values ('${A}','a@x.in'),('${B}','b@x.in'),('${ADM}','office@x.in'); insert into sis.students values ('${C}','a@x.in','Asha','00000000-0000-4000-8000-0000000000e1'),('${C}','b@x.in','Bala','00000000-0000-4000-8000-0000000000e1');`);
  await db.exec(readFileSync("supabase/migrations/247_campus_social.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/248_social_post_kinds.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/249_social_follows_stories_mentors.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/250_social_tags_notifications.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/251_social_media.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/253_social_staff_kinds.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/254_social_directory.sql", "utf8"));
  const tx = db as unknown as Tx, a = me(A, "Asha"), b = me(B, "Bala"), admin = me(ADM, "Office", true);

  await expect(createPost(tx, a, "x", null, false, "gossip" as never)).rejects.toThrow(/Choose what/);
  await expect(createPost(tx, a, "x", null, false, "project", "not a link")).rejects.toThrow(/web address/);
  await createPost(tx, a, "My project", null, false, "project", "github.com/asha/app");
  expect((await db.query<{ link: string }>("select link from social.posts where kind='project'")).rows[0].link).toBe("https://github.com/asha/app");
  const post = await createPost(tx, a, "  Hello campus  ", null, false);
  await expect(createPost(tx, a, "x", null, true)).rejects.toThrow(/college office/);
  await expect(createPost(tx, a, "   ", null, false)).rejects.toThrow(/Write something/);
  await addComment(tx, b, post, "Welcome!"); await toggleLike(tx, b, post); await toggleLike(tx, b, post); await toggleLike(tx, b, post);
  expect((await db.query<{ n: number }>("select count(*)::int n from social.likes")).rows[0].n).toBe(1);

  const club = await createGroup(tx, a, "Photography club", "club", null);
  await expect(createGroup(tx, a, "CSE 2024", "department", null)).rejects.toThrow(/office/);
  await expect(createGroup(tx, b, "Photography club", "club", null)).rejects.toThrow(/already exists/);
  const secret = await createPost(tx, a, "Members only", club, false);
  await expect(addComment(tx, b, secret, "hi")).rejects.toThrow(/no longer available/);
  await expect(createPost(tx, b, "mine too", club, false)).rejects.toThrow(/Join the group/);
  await joinGroup(tx, b, club, true); await addComment(tx, b, secret, "now I can");
  const dept = await createGroup(tx, admin, "CSE 2024", "department", null, [A]);
  await expect(joinGroup(tx, b, dept, true)).rejects.toThrow(/college office/);

  const chat = await openConversation(tx, a, B);
  expect(await openConversation(tx, b, A)).toBe(chat);
  await sendMessage(tx, b, chat, "Hi Asha");
  await expect(sendMessage(tx, me("00000000-0000-4000-8000-0000000000d4", "Stranger"), chat, "hi")).rejects.toThrow(/not yours/);

  await reportPost(tx, b, post, "Spam");
  await expect(removePost(tx, b, post, null)).rejects.toThrow(/cannot remove/);
  await removePost(tx, admin, post, "Reported as spam");
  expect((await db.query<{ n: number }>("select count(*)::int n from social.reports where resolved_at is not null")).rows[0].n).toBe(1);
  await expect(toggleLike(tx, b, post)).rejects.toThrow(/no longer available/);

  // following, stories, mentors
  await expect(setFollow(tx, a, A, true)).rejects.toThrow(/yourself/);
  await setFollow(tx, a, B, true); await setFollow(tx, a, B, true);
  expect((await db.query<{ n: number }>("select count(*)::int n from social.follows")).rows[0].n).toBe(1);
  await setFollow(tx, a, B, false);
  await createStory(tx, a, " Study group at 5 ", "mint");
  await expect(createStory(tx, a, "x", "purple")).rejects.toThrow(/colour/);
  await expect(createStory(tx, a, "x".repeat(281), "sky")).rejects.toThrow(/280/);
  expect((await db.query<{ n: number }>("select count(*)::int n from social.stories where expires_at > now() + interval '23 hours'")).rows[0].n).toBe(1);
  await expect(requestMentor(tx, a, B, "Help me with DSA")).rejects.toThrow(/not taking/);
  await offerMentoring(tx, b, "DSA, interviews", "", true);
  await requestMentor(tx, a, B, "Help me with DSA");
  await expect(requestMentor(tx, a, B, "Again please")).rejects.toThrow(/already have a request/);
  const reqId = (await db.query<{ id: string }>("select id from social.mentor_requests")).rows[0].id;
  await expect(answerMentorRequest(tx, a, reqId, true)).rejects.toThrow(/already been answered/);
  const chat2 = await answerMentorRequest(tx, b, reqId, true);
  expect((await db.query<{ body: string }>("select body from social.messages where conversation_id=$1 order by id desc limit 1", [chat2])).rows[0].body).toMatch(/Mentoring request: Help me with DSA/);
  await expect(answerMentorRequest(tx, b, reqId, false)).rejects.toThrow(/already been answered/);

  // tagging and notifications
  const tagged = await createPost(tx, a, "Thanks @college for the lab! cc Bala", null, false, "update", null, [B]);
  const inbox = async (u: string) => (await db.query<{ kind: string }>("select kind from social.notifications where user_id=$1 order by created_at", [u])).rows.map((r) => r.kind);
  expect(await inbox(B)).toContain("mention");
  expect(await inbox(ADM)).toContain("college_tag");
  expect((await db.query<{ tag_college: boolean }>("select tag_college from social.posts where id=$1", [tagged])).rows[0].tag_college).toBe(true);
  await expect(createPost(tx, a, "x", null, false, "update", null, ["00000000-0000-4000-8000-0000000000d4"])).rejects.toThrow(/only tag people/);
  const before = (await inbox(A)).length;
  await addComment(tx, b, tagged, "Congrats"); await setFollow(tx, b, A, true);
  expect((await inbox(A)).slice(before)).toEqual(["comment", "follow"]);
  await setFollow(tx, b, A, true);
  expect((await inbox(A)).length).toBe(before + 2);
});
