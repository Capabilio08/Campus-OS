"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { campusTx } from "@/lib/campus/db";
import { fail, FormError, type FormState } from "@/lib/campus/auth";
import { currentPerson } from "@/lib/campus/person";
import { addPublication, ProfileError, PROFILE_FIELDS, PUBLICATION_FIELDS, removePublication, saveAcademicProfile } from "@/lib/campus/staff-profile";
import { createServiceClient } from "@/lib/supabase/service";
import { removeMedia, uploadImage } from "@/lib/pulse/media";
import { type Kind, answerMentorRequest, createStory, offerMentoring, requestMentor, setFollow, addComment, createGroup, createPost, joinGroup, openConversation, removePost, reportPost, saveProfile, sendMessage, SocialError, toggleLike, type Me, type Tx } from "@/lib/campus/social";

const uuid = z.string().uuid();
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

async function run(work: (tx: Tx, me: Me, email: string) => Promise<string | void>): Promise<FormState & { id?: string }> {
  try {
    const p = await currentPerson();
    let id: string | undefined;
    await campusTx(async (tx) => {
      await tx.query("insert into social.profiles(college_id, user_id, email) values ($1,$2,$3) on conflict (college_id, user_id) do update set email=excluded.email", [p.collegeId, p.userId, p.email]);
      const r = await work(tx as unknown as Tx, p, p.email); id = typeof r === "string" ? r : undefined;
    });
    revalidatePath("/me", "layout"); revalidatePath("/org/campus", "layout");
    return { ok: "Done.", id };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e instanceof SocialError ? new FormError(e.message) : e);
  }
}

/** A file chosen in a form, or null when none was chosen. */
const picked = (f: FormData, k: string) => { const v = f.get(k); return v instanceof File && v.size > 0 ? v : null; };

export async function postAction(_: FormState, f: FormData) {
  const me = await currentPerson();
  const service = createServiceClient();
  const stored: string[] = [];
  const media: { imagePath?: string; attachmentPath?: string; attachmentName?: string } = {};
  for (const [field, purpose] of [["photo", "post"], ["pdf", me.kind === "staff" ? "material" : "doc"]] as const) {
    const file = picked(f, field);
    if (!file) continue;
    const up = await uploadImage(service, me.userId, purpose, file);
    if (!up.ok) { await removeMedia(service, stored); return { error: up.message }; }
    stored.push(up.path);
    if (field === "photo") media.imagePath = up.path; else { media.attachmentPath = up.path; media.attachmentName = file.name; }
  }
  const r = await run((tx, me2) => createPost(tx, me2, str(f, "body"), str(f, "groupId") ? uuid.parse(str(f, "groupId")) : null, str(f, "as") === "college", (str(f, "kind") || "update") as Kind, str(f, "link") || null, f.getAll("tag").map(String).filter((t) => uuid.safeParse(t).success), str(f, "tagCollege") === "1", media).then(() => undefined));
  if (r.error) await removeMedia(service, stored); // the post was refused: do not leave the files behind
  return r.error ? r : { ok: "Posted." };
}
export async function commentAction(_: FormState, f: FormData) { return run((tx, me) => addComment(tx, me, uuid.parse(str(f, "postId")), str(f, "body"))); }
export async function likeAction(f: FormData) { await run((tx, me) => toggleLike(tx, me, uuid.parse(str(f, "postId")))); }
export async function reportAction(_: FormState, f: FormData) { const r = await run((tx, me) => reportPost(tx, me, uuid.parse(str(f, "postId")), str(f, "reason"))); return r.error ? r : { ok: "Reported. The college office will look at it." }; }
export async function removeAction(_: FormState, f: FormData) { return run((tx, me) => removePost(tx, me, uuid.parse(str(f, "postId")), str(f, "reason").trim() || null)); }
export async function profileAction(_: FormState, f: FormData) { const r = await run((tx, me, email) => saveProfile(tx, me, email, { headline: str(f, "headline"), bio: str(f, "bio"), location: str(f, "location") })); return r.error ? r : { ok: "Profile saved." }; }

export async function startChatAction(f: FormData) {
  const r = await run((tx, me) => openConversation(tx, me, uuid.parse(str(f, "to"))));
  if (r.id) redirect(`/me/messages/${r.id}`);
}
export async function messageAction(_: FormState, f: FormData) { return run((tx, me) => sendMessage(tx, me, uuid.parse(str(f, "conversationId")), str(f, "body"))); }

export async function groupAction(_: FormState, f: FormData) {
  const r = await run((tx, me) => createGroup(tx, me, str(f, "name"), z.enum(["class", "department", "club"]).parse(str(f, "kind") || "club"), str(f, "about") || null));
  if (r.id) redirect(`/me/groups/${r.id}`);
  return r;
}
export async function membershipAction(f: FormData) { await run((tx, me) => joinGroup(tx, me, uuid.parse(str(f, "groupId")), str(f, "join") === "1")); }

export async function followAction(f: FormData) { await run((tx, me) => setFollow(tx, me, uuid.parse(str(f, "to")), str(f, "follow") === "1")); }
export async function storyAction(_: FormState, f: FormData) {
  const me = await currentPerson();
  const service = createServiceClient();
  const file = picked(f, "photo");
  let path: string | null = null;
  if (file) { const up = await uploadImage(service, me.userId, "story", file); if (!up.ok) return { error: up.message }; path = up.path; }
  const r = await run((tx, me2) => createStory(tx, me2, str(f, "body"), str(f, "tone") || "sky", path));
  if (r.error && path) await removeMedia(service, [path]);
  return r.error ? r : { ok: "Your story is live for 24 hours." };
}
export async function mentorProfileAction(_: FormState, f: FormData) { const r = await run((tx, me) => offerMentoring(tx, me, str(f, "topics"), str(f, "about"), str(f, "open") === "on")); return r.error ? r : { ok: "Saved." }; }
export async function mentorRequestAction(_: FormState, f: FormData) { const r = await run((tx, me) => requestMentor(tx, me, uuid.parse(str(f, "mentorId")), str(f, "message"))); return r.error ? r : { ok: "Request sent. You will see the chat in Messages once they accept." }; }
export async function mentorAnswerAction(f: FormData) {
  const r = await run((tx, me) => answerMentorRequest(tx, me, uuid.parse(str(f, "requestId")), str(f, "accept") === "1").then((c) => c ?? undefined));
  if (r.id) redirect(`/me/messages/${r.id}`);
}

// ---- a staff member's own academic profile ----
async function mine<T>(work: (tx: Tx, c: { collegeId: string; userId: string }) => Promise<T>): Promise<FormState> {
  try {
    const me = await currentPerson();
    if (me.kind !== "staff") return { error: "Only staff have an academic profile." };
    await campusTx(async (tx) => {
      const own = await tx.query("select 1 from hr.staff where user_id=$1 and college_id=$2", [me.platformId ?? me.userId, me.collegeId]);
      if (!own.rows.length) throw new FormError("Your staff record was not found.");
      await work(tx as unknown as Tx, { collegeId: me.collegeId, userId: me.platformId ?? me.userId });
    });
    revalidatePath("/me", "layout"); revalidatePath("/org/campus", "layout");
    return { ok: "Saved." };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e instanceof ProfileError ? new FormError(e.message) : e);
  }
}
const pick = (f: FormData, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, str(f, k)]));
export async function saveMyProfileAction(_: FormState, f: FormData) { return mine((tx, c) => saveAcademicProfile(tx, c.collegeId, c.userId, pick(f, PROFILE_FIELDS))); }
export async function addMyPublicationAction(_: FormState, f: FormData) { return mine((tx, c) => addPublication(tx, c.collegeId, c.userId, pick(f, PUBLICATION_FIELDS))); }
export async function removeMyPublicationAction(_: FormState, f: FormData) { return mine((tx, c) => removePublication(tx, c.collegeId, c.userId, str(f, "pubId"))); }
