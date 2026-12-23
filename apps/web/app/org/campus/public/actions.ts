"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams } from "@/lib/campus/db";
import { IMAGE_TYPES, MAX_IMAGES, MAX_POST_BYTES, PageInput, PostInput, safeFileName } from "@/lib/campus/public-page";

const BUCKET = "college-public";
const flag = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string) : "");
const firstIssue = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "Check the form and try again";
const files = (f: FormData, k: string): File[] => f.getAll(k).filter((x): x is File => x instanceof File && x.size > 0);

/** The first bytes of a file say what it really is, whatever its name claims. */
function looksLike(type: string, b: Uint8Array): boolean {
  const at = (s: string, o = 0) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (type === "application/pdf") return at("%PDF");
  if (type === "image/png") return b[0] === 0x89 && at("PNG", 1);
  if (type === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === "image/webp") return at("RIFF") && at("WEBP", 8);
  return false;
}

/** Checks one uploaded file and stores it; returns where it went. */
async function store(collegeId: string, file: File, allowed: string[], folder: string): Promise<{ path: string; name: string }> {
  if (!allowed.includes(file.type)) throw new FormError(allowed.length === 1 ? "Attach a PDF file." : "Use a PNG, JPEG or WebP picture.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!looksLike(file.type, bytes)) throw new FormError(`“${file.name}” is not a real ${file.type.split("/")[1].toUpperCase()} file.`);
  const name = safeFileName(file.name);
  const path = `${collegeId}/${folder}/${randomUUID()}-${name}`;
  const up = await createServiceClient().storage.from(BUCKET).upload(path, bytes, { contentType: file.type, upsert: false });
  if (up.error) throw new FormError("A file could not be uploaded. Nothing was saved.");
  return { path, name };
}

const forget = async (paths: (string | null | undefined)[]) => {
  const list = paths.filter((p): p is string => Boolean(p));
  if (list.length) await createServiceClient().storage.from(BUCKET).remove(list);
};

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
  const stored: string[] = [];
  try {
    const { collegeId, actorId } = await campusAdmin();
    const parsed = PostInput.safeParse({ kind: str(f, "kind"), title: str(f, "title"), body: str(f, "body"), important: false, pinned: flag(f, "pinned"), eventOn: str(f, "eventOn"), publish: str(f, "intent") === "publish" });
    if (!parsed.success) throw new FormError(firstIssue(parsed.error));
    const v = parsed.data;

    const photos = files(f, "photos");
    const pdf = files(f, "attachment")[0];
    if (photos.length > MAX_IMAGES) throw new FormError(`Add up to ${MAX_IMAGES} photos to one post.`);
    if (photos.reduce((n, p) => n + p.size, 0) + (pdf?.size ?? 0) > MAX_POST_BYTES) throw new FormError("The photos and file are too large together. Try fewer photos or a smaller file (4 MB in total).");

    const images: string[] = [];
    for (const p of photos) { const s = await store(collegeId, p, IMAGE_TYPES, "posts"); stored.push(s.path); images.push(s.path); }
    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;
    if (pdf) { const s = await store(collegeId, pdf, ["application/pdf"], "posts"); stored.push(s.path); attachmentPath = s.path; attachmentName = s.name; }

    const name = await authorName(actorId);
    await campusQueryParams(
      `insert into campus_ops.public_posts (college_id, kind, title, body, important, pinned, event_on, images, attachment_path, attachment_name, status, published_at, author_name, created_by)
       values ($1,$2,$3,$4,false,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [collegeId, v.kind, v.title, v.body, v.pinned && v.publish, v.kind === "event" ? v.eventOn : null, images, attachmentPath, attachmentName, v.publish ? "published" : "draft", v.publish ? new Date().toISOString() : null, name, actorId],
    );
    await refresh(collegeId);
    return { ok: v.publish ? "Published. It is on your public page now." : "Saved as a draft. Publish it when it is ready." };
  } catch (e) {
    await forget(stored);
    return fail(e, "That could not be posted. Nothing was changed.");
  }
}

type Op = "publish" | "unpublish" | "pin" | "unpin" | "delete";
const OPS: Op[] = ["publish", "unpublish", "pin", "unpin", "delete"];

/** One button on one post. The post must belong to the signed-in admin's own college. */
export async function postOpAction(f: FormData): Promise<void> {
  const { collegeId } = await campusAdmin();
  const id = str(f, "id");
  const op = str(f, "op") as Op;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !OPS.includes(op)) return;
  if (op === "delete") {
    const r = await campusQueryParams<{ images: string[]; attachment_path: string | null }>("delete from campus_ops.public_posts where id = $1 and college_id = $2 returning images, attachment_path", [id, collegeId]);
    if (r[0]) await forget([...r[0].images, r[0].attachment_path]);
  } else {
    const set: Record<Exclude<Op, "delete">, string> = {
      publish: "status = 'published', published_at = coalesce(published_at, now())",
      unpublish: "status = 'draft', pinned = false",
      pin: "pinned = true",
      unpin: "pinned = false",
    };
    const guard = op === "pin" ? " and status = 'published'" : "";
    await campusQueryParams(`update campus_ops.public_posts set ${set[op]}, updated_at = now() where id = $1 and college_id = $2${guard}`, [id, collegeId]);
  }
  await refresh(collegeId);
}

export async function savePageAction(_prev: FormState, f: FormData): Promise<FormState> {
  const stored: string[] = [];
  try {
    const { collegeId } = await campusAdmin();
    const parsed = PageInput.safeParse({ isPublic: flag(f, "isPublic"), collegeType: str(f, "collegeType"), tagline: str(f, "tagline"), about: str(f, "about"), website: str(f, "website"), email: str(f, "email"), phone: str(f, "phone"), address: str(f, "address"), established: str(f, "established") });
    if (!parsed.success) throw new FormError(firstIssue(parsed.error));
    const v = parsed.data;

    const old = (await campusQueryParams<{ cover_path: string | null; logo_path: string | null }>("select cover_path, logo_path from campus_ops.public_page where college_id = $1", [collegeId]))[0];
    let cover = old?.cover_path ?? null;
    let logo = old?.logo_path ?? null;
    const drop: (string | null)[] = [];
    const newCover = files(f, "cover")[0];
    const newLogo = files(f, "logo")[0];
    if (newCover) { const s = await store(collegeId, newCover, IMAGE_TYPES, "page"); stored.push(s.path); drop.push(cover); cover = s.path; }
    else if (flag(f, "removeCover")) { drop.push(cover); cover = null; }
    if (newLogo) { const s = await store(collegeId, newLogo, IMAGE_TYPES, "page"); stored.push(s.path); drop.push(logo); logo = s.path; }
    else if (flag(f, "removeLogo")) { drop.push(logo); logo = null; }

    await campusQueryParams(
      `insert into campus_ops.public_page (college_id, is_public, college_type, tagline, about, website, email, phone, address, established, cover_path, logo_path, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now())
       on conflict (college_id) do update set is_public=$2, college_type=$3, tagline=$4, about=$5, website=$6, email=$7, phone=$8, address=$9, established=$10, cover_path=$11, logo_path=$12, updated_at=now()`,
      [collegeId, v.isPublic, v.collegeType, v.tagline, v.about, v.website, v.email, v.phone, v.address, v.established, cover, logo],
    );
    await forget(drop);
    await refresh(collegeId);
    return { ok: v.isPublic ? "Saved. Your public page is on." : "Saved. The public page is off, so nobody outside the college can see it." };
  } catch (e) {
    await forget(stored);
    return fail(e, "That could not be saved. Nothing was changed.");
  }
}
