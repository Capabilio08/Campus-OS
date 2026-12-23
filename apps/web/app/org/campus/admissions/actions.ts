"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { normalisePhone } from "@/lib/campus/pii";

const uuid = z.string().uuid("Choose from the list");
const name = z.string().trim().min(1, "Enter the name").max(160);
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const mobile = (raw: string) => { try { return normalisePhone(raw); } catch (e) { throw new FormError((e as Error).message); } };

type Tx = Parameters<Parameters<typeof campusTx>[0]>[0];

async function run(form: FormData, work: (tx: Tx, who: { collegeId: string; actorId: string }, data: Record<string, unknown>) => Promise<string>): Promise<FormState> {
  try {
    const who = await campusAdmin();
    const data = Object.fromEntries([...form.entries()].map(([k, v]) => [k, blank(v)]));
    const ok = await campusTx((tx) => work(tx, who, data));
    revalidatePath("/org/campus", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    return fail(e);
  }
}

export async function addEnquiryAction(_: FormState, form: FormData) {
  return run(form, async (tx, { collegeId }, d) => {
    const v = z.object({ name, mobile: z.string("Enter the mobile number"), programId: uuid.optional(), note: z.string().max(500).optional() }).parse(d);
    await tx.query("insert into adm.enquiries(college_id, program_id, name, mobile, note) values ($1,$2,$3,$4,$5)", [collegeId, v.programId ?? null, v.name, mobile(v.mobile), v.note ?? null]);
    return "Enquiry saved.";
  });
}

export async function enquiryStatusAction(_: FormState, form: FormData) {
  return run(form, async (tx, { collegeId }, d) => {
    const v = z.object({ id: uuid, status: z.enum(["followed_up", "closed"]) }).parse(d);
    await tx.query("update adm.enquiries set status=$3 where id=$2 and college_id=$1", [collegeId, v.id, v.status]);
    return "Updated.";
  });
}

export async function seatsAction(_: FormState, form: FormData) {
  return run(form, async (tx, { collegeId }, d) => {
    const v = z.object({ programId: uuid, academicYearId: uuid, seats: z.coerce.number().int().min(0).max(5000) }).parse(d);
    const own = (await tx.query("select 1 from acad.programs p, acad.academic_years y where p.id=$2 and y.id=$3 and p.college_id=$1 and y.college_id=$1", [collegeId, v.programId, v.academicYearId])).rows.length;
    if (!own) throw new FormError("That programme or year does not belong to this college.");
    await tx.query("insert into adm.seat_matrix(college_id, program_id, academic_year_id, seats) values ($1,$2,$3,$4) on conflict (program_id, academic_year_id) do update set seats = excluded.seats", [collegeId, v.programId, v.academicYearId, v.seats]);
    return "Seats saved.";
  });
}
