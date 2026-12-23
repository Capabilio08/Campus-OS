"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams } from "@/lib/campus/db";
import { ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES, PageInput, PostInput, safeFileName } from "@/lib/campus/public-page";

const BUCKET = "college-public";
const flag = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string) : "");
const firstIssue = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "Check the form and try again";

/** The first bytes of a file say what it really is, whatever its name claims. */
function looksLike(type: string, b: Uint8Array): boolean {
  const at = (s: string, o = 0) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (type === "application/pdf") return at("%PDF");
  if (type === "image/png") return b[0] === 0x89 && at("PNG", 1);
  if (type === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === "image/webp") return at("RIFF") && at("WEBP", 8);
  return false;
}

async function authorName(actorId: string): Promise<string> {
  const r = await campusQueryParams<{ full_name: string }>("select full_name from platform.users where id = $1", [actorId]);
  return r[0]?.full_name ?? "College office";
}

async function slugOf(collegeId: string): Promise<string | null> {
  const r = await campusQueryParams<{ slug: string }>("select i.slug from platform.colleges c join public.institutions i on i.id = c.institution_id where c.id = $1", [collegeId]);
  return r[0]?.slug ?? null;
}

async function refresh(collegeId: string) {
  revalidatePath("/org/campus/public");
  const slug = await slugOf(collegeId);
  if (slug) revalidatePath(`/college/${slug}`);
}

export async function createPostAction(_prev: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const parsed = PostInput.safeParse({ kind: str(f, "kind"), title: str(f, "title"), body: str(f, "body"), important: flag(f, "important"), pinned: flag(f, "pinned"), eventOn: str(f, "eventOn"), publish: str(f, "intent") === "publish" });
    if (!parsed.success) throw new FormError(firstIssue(parsed.error));
    const v = parsed.data;

    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;
    const file = f.get("attachment");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_ATTACHMENT_BYTES) throw new FormError("The file is too large. The limit is 4 MB.");
      if (!ATTACHMENT_TYPES.includes(file.type)) throw new FormError("Attach a PDF, PNG, JPEG or WebP file.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!looksLike(file.type, bytes)) throw new FormError("That file is not a real " + file.type.split("/")[1].toUpperCase() + ".");
      attachmentName = safeFileName(file.name);
      attachmentPath = `${collegeId}/${randomUUID()}-${attachmentName}`;
      const up = await createServiceClient().storage.from(BUCKET).upload(attachmentPath, bytes, { contentType: file.type, upsert: false });
      if (up.error) throw new FormError("The file could not be uploaded. Nothing was posted.");
    }

    const name = await authorName(actorId);
    await campusQueryParams(
      `insert into campus_ops.public_posts (college_id, kind, title, body, important, pinned, event_on, attachment_path, attachment_name, status, published_at, author_name, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [collegeId, v.kind, v.title, v.body, v.important, v.pinned, v.kind === "event" ? v.eventOn : null, attachmentPath, attachmentName, v.publish ? "published" : "draft", v.publish ? new Date().toISOString() : null, name, actorId],
    );
    await refresh(collegeId);
    return { ok: v.publish ? "Published. It is on the public page now." : "Saved as a draft. Publish it when it is ready." };
  } catch (e) {
    return fail(e, "That could not be posted. Nothing was changed.");
  }
}

type Op = "publish" | "unpublish" | "pin" | "unpin" | "hot" | "cool" | "delete";
const OPS: Op[] = ["publish", "unpublish", "pin", "unpin", "hot", "cool", "delete"];

/** One button on one post. The post must belong to the signed-in admin's own college. */
export async function postOpAction(f: FormData): Promise<void> {
  const { collegeId } = await campusAdmin();
  const id = str(f, "id");
  const op = str(f, "op") as Op;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !OPS.includes(op)) return;
  if (op === "delete") {
    const r = await campusQueryParams<{ attachment_path: string | null }>("delete from campus_ops.public_posts where id = $1 and college_id = $2 returning attachment_path", [id, collegeId]);
    const path = r[0]?.attachment_path;
    if (path) await createServiceClient().storage.from(BUCKET).remove([path]);
  } else {
    const set: Record<Exclude<Op, "delete">, string> = {
      publish: "status = 'published', published_at = coalesce(published_at, now())",
      unpublish: "status = 'draft', pinned = false",
      pin: "pinned = true",
      unpin: "pinned = false",
      hot: "important = true",
      cool: "important = false",
    };
    const guard = op === "pin" ? " and status = 'published'" : "";
    await campusQueryParams(`update campus_ops.public_posts set ${set[op]}, updated_at = now() where id = $1 and college_id = $2${guard}`, [id, collegeId]);
  }
  await refresh(collegeId);
}

export async function savePageAction(_prev: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const parsed = PageInput.safeParse({ isPublic: flag(f, "isPublic"), tagline: str(f, "tagline"), about: str(f, "about"), website: str(f, "website"), email: str(f, "email"), phone: str(f, "phone"), address: str(f, "address"), established: str(f, "established") });
    if (!parsed.success) throw new FormError(firstIssue(parsed.error));
    const v = parsed.data;
    await campusQueryParams(
      `insert into campus_ops.public_page (college_id, is_public, tagline, about, website, email, phone, address, established, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
       on conflict (college_id) do update set is_public=$2, tagline=$3, about=$4, website=$5, email=$6, phone=$7, address=$8, established=$9, updated_at=now()`,
      [collegeId, v.isPublic, v.tagline, v.about, v.website, v.email, v.phone, v.address, v.established],
    );
    await refresh(collegeId);
    return { ok: v.isPublic ? "Saved. The public page is on." : "Saved. The public page is off, so only you can see your posts." };
  } catch (e) {
    return fail(e, "That could not be saved. Nothing was changed.");
  }
}
