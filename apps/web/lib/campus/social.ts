/** The college community: who may post where, what a post shows, and how messages and groups work. All in the caller's transaction. */
export interface Tx { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> }
export class SocialError extends Error {}
export interface Me { userId: string; collegeId: string; name: string; kind: "student" | "staff" | "college"; isAdmin: boolean }

/** Tell someone something happened. Never to yourself. */
export async function notify(tx: Tx, me: Me, userIds: string[], kind: "mention" | "college_tag" | "comment" | "follow" | "mentor" | "message", message: string, postId: string | null = null) {
  const to = [...new Set(userIds)].filter((u) => u !== me.userId);
  if (!to.length) return;
  await tx.query("insert into social.notifications(college_id, user_id, kind, actor_id, actor_name, post_id, text) select $1, u, $2, $3, $4, $5, $6 from unnest($7::uuid[]) u", [me.collegeId, kind, me.userId, me.name, postId, message.slice(0, 300), to]);
}
/** The office: principals and registrars. They are told when someone tags the college. */
const admins = async (tx: Tx, collegeId: string) => (await tx.query<{ user_id: string }>(
  `select distinct d.auth_id user_id from social.directory d where d.college_id=$1 and d.kind='staff' and d.active
      and exists (select 1 from platform.memberships m join platform.roles r on r.id=m.role_id where m.user_id=d.platform_id and m.college_id=$1 and m.status='active' and r.code in ('principal_admin','registrar'))`, [collegeId])).rows.map((r) => r.user_id);

const text = (v: string, max: number, what: string) => {
  const t = v.trim();
  if (!t) throw new SocialError(`Write something first.`);
  if (t.length > max) throw new SocialError(`${what} can be at most ${max} characters.`);
  return t;
};

/** A member of a group (or anyone, for a post to the whole college). College posts can only come from an admin. */
export interface Media { imagePath?: string | null; attachmentPath?: string | null; attachmentName?: string | null }
const mine = (me: Me, purpose: string, path?: string | null) => (!path || (path.startsWith(`${me.userId}/${purpose}/`) && !path.includes("..") && path.length <= 300) ? path ?? null : (() => { throw new SocialError("That file does not belong to you."); })());

/** A shared file may be a PDF (doc) or, for staff, a Word, Excel or PowerPoint file (material); either way it must be in the sender's own folder. */
const attachment = (me: Me, path?: string | null) => (!path ? null : path.startsWith(`${me.userId}/material/`) ? mine(me, "material", path) : mine(me, "doc", path));

export const KINDS = ["update", "insight", "project", "resource", "question", "achievement", "idea", "material"] as const;
export type Kind = (typeof KINDS)[number];

export async function createPost(tx: Tx, me: Me, body: string, groupId: string | null, asCollege: boolean, kind: Kind = "update", link: string | null = null, tagged: string[] = [], tagCollege = false, media: Media = {}): Promise<string> {
  if (!KINDS.includes(kind)) throw new SocialError("Choose what you are sharing.");
  const url = link?.trim() ? (/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`) : null;
  if (url && !/^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/i.test(url)) throw new SocialError("That link does not look like a web address.");
  if (url && url.length > 300) throw new SocialError("That link is too long.");
  const b = text(body, 2000, "A post");
  if (asCollege && !me.isAdmin) throw new SocialError("Only the college office can post as the college.");
  if (groupId) {
    const g = (await tx.query("select 1 from social.groups g join social.group_members m on m.group_id=g.id where g.id=$1 and g.college_id=$2 and not g.archived and m.user_id=$3", [groupId, me.collegeId, me.userId])).rows;
    if (!g.length) throw new SocialError("Join the group before posting in it.");
  }
  // "@college" in the text tags the college too
  const toCollege = tagCollege || /(^|\s)@college\b/i.test(b);
  const people = [...new Set(tagged)].filter((u) => u !== me.userId).slice(0, 10);
  if (people.length) {
    // only people of this college can be tagged, and in a group post only its members
    const ok = (await tx.query<{ id: string }>(
      `select u id from unnest($2::uuid[]) u where exists (select 1 from social.directory d where d.auth_id=u and d.college_id=$1 and d.active) and ($3::uuid is null or exists (select 1 from social.group_members g where g.group_id=$3 and g.user_id=u))`, [me.collegeId, people, groupId])).rows.map((r) => r.id);
    if (ok.length !== people.length) throw new SocialError("You can only tag people at your college" + (groupId ? " who are in this group." : "."));
  }
  const id = (await tx.query<{ id: string }>(
    "insert into social.posts(college_id, group_id, author_id, author_name, author_kind, body, kind, link, tag_college, image_path, attachment_path, attachment_name) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id",
    [me.collegeId, groupId, me.userId, me.name, asCollege ? "college" : me.kind === "student" ? "student" : "staff", b, kind, url, toCollege, mine(me, "post", media.imagePath), attachment(me, media.attachmentPath), media.attachmentName?.slice(0, 120) ?? null])).rows[0].id;
  if (people.length) await tx.query("insert into social.post_tags(post_id, user_id) select $1, u from unnest($2::uuid[]) u", [id, people]);
  const snippet = b.length > 90 ? `${b.slice(0, 90)}…` : b;
  await notify(tx, me, people, "mention", `${me.name} tagged you: “${snippet}”`, id);
  if (toCollege) await notify(tx, me, await admins(tx, me.collegeId), "college_tag", `${me.name} tagged the college: “${snippet}”`, id);
  return id;
}

async function visiblePost(tx: Tx, me: Me, postId: string) {
  const p = (await tx.query<{ id: string; group_id: string | null }>(
    `select p.id, p.group_id from social.posts p where p.id=$1 and p.college_id=$2 and p.removed_at is null
       and (p.group_id is null or exists (select 1 from social.group_members m where m.group_id=p.group_id and m.user_id=$3))`, [postId, me.collegeId, me.userId])).rows[0];
  if (!p) throw new SocialError("That post is no longer available.");
}

export async function addComment(tx: Tx, me: Me, postId: string, body: string) {
  const b = text(body, 600, "A comment");
  await visiblePost(tx, me, postId);
  await tx.query("insert into social.comments(post_id, author_id, author_name, body) values ($1,$2,$3,$4)", [postId, me.userId, me.name, b]);
  const owner = (await tx.query<{ author_id: string }>("select author_id from social.posts where id=$1", [postId])).rows[0];
  if (owner) await notify(tx, me, [owner.author_id], "comment", `${me.name} commented: “${b.length > 90 ? `${b.slice(0, 90)}…` : b}”`, postId);
}

export async function toggleLike(tx: Tx, me: Me, postId: string) {
  await visiblePost(tx, me, postId);
  const gone = await tx.query("delete from social.likes where post_id=$1 and user_id=$2 returning post_id", [postId, me.userId]);
  if (!gone.rows.length) await tx.query("insert into social.likes(post_id, user_id) values ($1,$2)", [postId, me.userId]);
}

export async function reportPost(tx: Tx, me: Me, postId: string, reason: string) {
  const r = text(reason, 300, "A reason");
  await visiblePost(tx, me, postId);
  await tx.query("insert into social.reports(college_id, post_id, reporter_id, reason) values ($1,$2,$3,$4) on conflict (post_id, reporter_id) do nothing", [me.collegeId, postId, me.userId, r]);
}

/** Authors remove their own posts; admins remove anyone's, with a reason that is kept. */
export async function removePost(tx: Tx, me: Me, postId: string, reason: string | null) {
  const own = me.isAdmin ? "" : "and author_id=$5";
  const r = await tx.query(`update social.posts set removed_at=now(), removed_by=$3, removed_reason=$4 where id=$1 and college_id=$2 and removed_at is null ${own} returning id`,
    me.isAdmin ? [postId, me.collegeId, me.userId, reason] : [postId, me.collegeId, me.userId, reason, me.userId]);
  if (!r.rows.length) throw new SocialError("You cannot remove that post.");
  await tx.query("update social.reports set resolved_at=now() where post_id=$1 and resolved_at is null", [postId]);
}

/** One conversation per pair of people, whichever of them starts it. */
export async function openConversation(tx: Tx, me: Me, otherId: string): Promise<string> {
  if (otherId === me.userId) throw new SocialError("You cannot message yourself.");
  const [a, b] = [me.userId, otherId].sort();
  return (await tx.query<{ id: string }>(
    `insert into social.conversations(college_id, a, b) values ($1,$2,$3) on conflict (college_id, a, b) do update set a=excluded.a returning id`, [me.collegeId, a, b])).rows[0].id;
}

export async function sendMessage(tx: Tx, me: Me, conversationId: string, body: string) {
  const b = text(body, 2000, "A message");
  const c = (await tx.query("select 1 from social.conversations where id=$1 and college_id=$2 and $3 in (a,b)", [conversationId, me.collegeId, me.userId])).rows;
  if (!c.length) throw new SocialError("That conversation is not yours.");
  await tx.query("insert into social.messages(conversation_id, sender_id, body) values ($1,$2,$3)", [conversationId, me.userId, b]);
  await tx.query("update social.conversations set last_message_at=now() where id=$1", [conversationId]);
}

/** Anyone may start a club. Class and department groups are made by the office, which adds every matching student. */
export async function createGroup(tx: Tx, me: Me, name: string, kind: "class" | "department" | "club", about: string | null, userIds: string[] = []): Promise<string> {
  if (kind !== "club" && !me.isAdmin) throw new SocialError("Only the college office can create class and department groups.");
  const n = text(name, 80, "A group name");
  if (n.length < 2) throw new SocialError("Give the group a name of at least two letters.");
  const g = (await tx.query<{ id: string }>("insert into social.groups(college_id, name, kind, about, created_by) values ($1,$2,$3,$4,$5) on conflict (college_id, name) do nothing returning id", [me.collegeId, n, kind, about?.trim().slice(0, 300) || null, me.userId])).rows[0];
  if (!g) throw new SocialError("A group with that name already exists.");
  await tx.query("insert into social.group_members(group_id, user_id, role) values ($1,$2,'admin')", [g.id, me.userId]);
  if (userIds.length) await tx.query("insert into social.group_members(group_id, user_id) select $1, u from unnest($2::uuid[]) u on conflict do nothing", [g.id, userIds]);
  return g.id;
}

export async function joinGroup(tx: Tx, me: Me, groupId: string, join: boolean) {
  const g = (await tx.query<{ kind: string }>("select kind from social.groups where id=$1 and college_id=$2 and not archived", [groupId, me.collegeId])).rows[0];
  if (!g) throw new SocialError("That group no longer exists.");
  if (join) {
    if (g.kind !== "club" && g.kind !== "general" && !me.isAdmin) throw new SocialError("Class and department groups are filled by the college office.");
    await tx.query("insert into social.group_members(group_id, user_id) values ($1,$2) on conflict do nothing", [groupId, me.userId]);
  } else await tx.query("delete from social.group_members where group_id=$1 and user_id=$2", [groupId, me.userId]);
}

export async function saveProfile(tx: Tx, me: Me, email: string, f: { headline: string; bio: string; location: string }) {
  const cut = (v: string, n: number, what: string) => { const t = v.trim(); if (t.length > n) throw new SocialError(`${what} can be at most ${n} characters.`); return t || null; };
  await tx.query(
    `insert into social.profiles(college_id, user_id, email, headline, bio, location) values ($1,$2,$3,$4,$5,$6)
     on conflict (college_id, user_id) do update set headline=excluded.headline, bio=excluded.bio, location=excluded.location, email=excluded.email, updated_at=now()`,
    [me.collegeId, me.userId, email.toLowerCase(), cut(f.headline, 120, "The headline"), cut(f.bio, 600, "The about text"), cut(f.location, 80, "The location")]);
}

// ---- following, stories, mentors ----

export async function setFollow(tx: Tx, me: Me, otherId: string, follow: boolean) {
  if (otherId === me.userId) throw new SocialError("You cannot follow yourself.");
  if (follow) {
    const added = await tx.query("insert into social.follows(college_id, follower_id, followed_id) values ($1,$2,$3) on conflict do nothing returning followed_id", [me.collegeId, me.userId, otherId]);
    if (added.rows.length) await notify(tx, me, [otherId], "follow", `${me.name} started following you`);
  }
  else await tx.query("delete from social.follows where college_id=$1 and follower_id=$2 and followed_id=$3", [me.collegeId, me.userId, otherId]);
}

export const TONES = ["sky", "peach", "mint", "lilac", "sand", "ink"] as const;
export async function createStory(tx: Tx, me: Me, body: string, tone: string, imagePath: string | null = null) {
  const b = text(body, 280, "A story");
  const image = mine(me, "story", imagePath);
  if (!TONES.includes(tone as (typeof TONES)[number])) throw new SocialError("Choose a colour.");
  await tx.query("insert into social.stories(college_id, author_id, author_name, body, tone, image_path) values ($1,$2,$3,$4,$5,$6)", [me.collegeId, me.userId, me.name, b, tone, image]);
}

/** Staff, and students who have chosen to help, can offer mentoring. Switching `open` off hides them without losing requests. */
export async function offerMentoring(tx: Tx, me: Me, topics: string, about: string, open: boolean) {
  const t = text(topics, 160, "The topics");
  if (t.length < 2) throw new SocialError("List at least one topic.");
  await tx.query(
    `insert into social.mentors(college_id, user_id, name, topics, about, open) values ($1,$2,$3,$4,$5,$6)
     on conflict (college_id, user_id) do update set name=excluded.name, topics=excluded.topics, about=excluded.about, open=excluded.open, updated_at=now()`,
    [me.collegeId, me.userId, me.name, t, about.trim().slice(0, 400) || null, open]);
}

export async function requestMentor(tx: Tx, me: Me, mentorId: string, message: string) {
  const m = text(message, 500, "The message");
  if (m.length < 3) throw new SocialError("Tell the mentor what you would like help with.");
  if (mentorId === me.userId) throw new SocialError("You cannot mentor yourself.");
  const ok = (await tx.query("select 1 from social.mentors where college_id=$1 and user_id=$2 and open", [me.collegeId, mentorId])).rows;
  if (!ok.length) throw new SocialError("That mentor is not taking requests right now.");
  const made = await tx.query("insert into social.mentor_requests(college_id, student_id, student_name, mentor_id, message) values ($1,$2,$3,$4,$5) on conflict do nothing returning id", [me.collegeId, me.userId, me.name, mentorId, m]);
  if (!made.rows.length) throw new SocialError("You already have a request waiting with this mentor.");
  await notify(tx, me, [mentorId], "mentor", `${me.name} asked for your mentoring: “${m.length > 80 ? `${m.slice(0, 80)}…` : m}”`);
}

/** Accepting opens a conversation between the two, with the student's message as its first line. */
export async function answerMentorRequest(tx: Tx, me: Me, requestId: string, accept: boolean): Promise<string | null> {
  const r = (await tx.query<{ student_id: string; message: string }>(
    "update social.mentor_requests set status=$3, answered_at=now() where id=$1 and college_id=$2 and mentor_id=$4 and status='pending' returning student_id, message",
    [requestId, me.collegeId, accept ? "accepted" : "declined", me.userId])).rows[0];
  if (!r) throw new SocialError("That request has already been answered.");
  await notify(tx, me, [r.student_id], "mentor", accept ? `${me.name} accepted your mentoring request` : `${me.name} cannot take your mentoring request right now`);
  if (!accept) return null;
  const chat = await openConversation(tx, me, r.student_id);
  await tx.query("insert into social.messages(conversation_id, sender_id, body) values ($1,$2,$3)", [chat, r.student_id, `Mentoring request: ${r.message}`]);
  await tx.query("update social.conversations set last_message_at=now() where id=$1", [chat]);
  return chat;
}
