"use server";

import { revalidatePath } from "next/cache";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { isFramework, PROFILE_FIELDS, TEMPLATES } from "@/lib/campus/accreditation/templates";

const MAX = 4000;
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
type Tx = { query: (sql: string, p?: unknown[]) => Promise<{ rows: unknown[] }> };

async function put(tx: Tx, collegeId: string, actorId: string, framework: string, key: string, value: string, evidence: string) {
  if (value.length > MAX) throw new FormError("That answer is too long. Keep it under 4,000 characters.");
  if (evidence && !/^https:\/\/\S+$/.test(evidence)) throw new FormError("A document link must start with https://");
  if (!value && !evidence) { await tx.query("delete from accred.entries where college_id=$1 and framework=$2 and key=$3", [collegeId, framework, key]); return; }
  await tx.query(
    `insert into accred.entries(college_id, framework, key, value, evidence_url, updated_by, updated_at) values ($1,$2,$3,$4,$5,$6,now())
     on conflict (college_id, framework, key) do update set value=excluded.value, evidence_url=excluded.evidence_url, updated_by=excluded.updated_by, updated_at=now()`,
    [collegeId, framework, key, value || null, evidence || null, actorId]);
}

/** Save every answer typed for one section of a report. Only questions that belong to the template can be saved. */
export async function saveSectionAction(_: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const fw = text(f, "framework");
    if (!isFramework(fw)) throw new FormError("Unknown report.");
    const section = TEMPLATES[fw].sections.find((s) => s.id === text(f, "section"));
    if (!section) throw new FormError("Unknown section.");
    await campusTx(async (tx) => { for (const it of section.items) await put(tx as unknown as Tx, collegeId, actorId, fw, it.key, text(f, `v_${it.key}`), text(f, `e_${it.key}`)); });
    revalidatePath("/org/campus/obe", "layout");
    return { ok: "Saved." };
  } catch (e) { return fail(e); }
}

/** The college's basic details, used on the cover of every report. */
export async function saveProfileAction(_: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId, actorId } = await campusAdmin();
    const email = text(f, "email");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new FormError("Enter a valid email address.");
    const site = text(f, "website");
    if (site && !/^https?:\/\/\S+$/.test(site)) throw new FormError("The website must start with http:// or https://");
    await campusTx(async (tx) => { for (const [k] of PROFILE_FIELDS) await put(tx as unknown as Tx, collegeId, actorId, "profile", k, text(f, k), ""); });
    revalidatePath("/org/campus/obe", "layout");
    return { ok: "Saved. The new details appear on every report." };
  } catch (e) { return fail(e); }
}
