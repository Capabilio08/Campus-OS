"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";

const str = (n: number) => z.string().trim().max(n).optional();
const raw = (f: FormData) => Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
const nul = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
const num = (v: unknown) => (v === "" || v === undefined ? null : v);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date").or(z.literal("")).optional();
const refresh = () => revalidatePath("/org/campus/library", "layout");
const zerr = (e: unknown) => (e instanceof z.ZodError ? { error: e.issues[0].message } : null);

export async function addBookAction(_p: FormState, form: FormData): Promise<FormState> {
  let id: string;
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      title: z.string().trim().min(2, "Enter the book title").max(200), author: str(160), isbn: str(30), category: str(80), publisher: str(120),
      copies: z.coerce.number().int().min(1, "Enter how many copies were bought").max(1000), price: z.coerce.number().min(0).optional().or(z.literal("")),
      purchasedOn: date, vendor: str(120), location: z.string().trim().min(1, "Say where the book is kept").max(80), shelf: str(40),
    }).parse(raw(form));
    id = await campusTx(async (tx) => {
      const isbn = nul(i.isbn) ?? `LIB-${randomUUID().slice(0, 8).toUpperCase()}`;
      if (nul(i.isbn)) {
        const ex = (await tx.query<{ id: string }>("select id from library.books where college_id=$1 and isbn=$2 for update", [collegeId, isbn])).rows[0];
        if (ex) { await tx.query("update library.books set copies = copies + $2 where id=$1", [ex.id, i.copies]); return ex.id; }
      }
      return (await tx.query<{ id: string }>(
        `insert into library.books (college_id, isbn, title, author, category, copies, shelf, publisher, purchased_on, price, vendor, location) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
        [collegeId, isbn, i.title, nul(i.author) ?? "Unknown", nul(i.category) ?? "General", i.copies, nul(i.shelf), nul(i.publisher), nul(i.purchasedOn), num(i.price), nul(i.vendor), i.location])).rows[0].id;
    });
  } catch (e) { return zerr(e) ?? fail(e); }
  refresh();
  redirect(`/org/campus/library/books/${id}`);
}

export async function issueBookAction(_p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({ bookId: z.string().uuid("Choose the book"), kind: z.enum(["student", "staff"]), personId: z.string().uuid("Choose who is borrowing"), dueOn: date }).parse(raw(form));
    const msg = await campusTx(async (tx) => {
      const set = (await tx.query<{ loan_days: number; max_books: number }>("select loan_days, max_books from library.settings where college_id=$1", [collegeId])).rows[0] ?? { loan_days: 14, max_books: 3 };
      const book = (await tx.query<{ title: string; copies: number }>("select title, copies from library.books where id=$1 and college_id=$2 for update", [i.bookId, collegeId])).rows[0];
      if (!book) throw new FormError("Book not found");
      const out = Number((await tx.query<{ n: string }>("select count(*) n from library.issues where book_id=$1 and returned_on is null", [i.bookId])).rows[0].n);
      if (out >= book.copies) throw new FormError(`All ${book.copies} copies of this book are out`);
      const col = i.kind === "student" ? "student_id" : "staff_id";
      const ok = (await tx.query(`select 1 from ${i.kind === "student" ? "sis.students" : "hr.staff"} where id=$1 and college_id=$2`, [i.personId, collegeId])).rowCount;
      if (!ok) throw new FormError("That person was not found");
      const has = Number((await tx.query<{ n: string }>(`select count(*) n from library.issues where ${col}=$1 and returned_on is null`, [i.personId])).rows[0].n);
      if (has >= set.max_books) throw new FormError(`They already hold ${has} books, the limit is ${set.max_books}`);
      const due = i.dueOn && i.dueOn !== "" ? i.dueOn : null;
      await tx.query(`insert into library.issues (college_id, book_id, ${col}, issued_on, due_on) values ($1,$2,$3,current_date, coalesce($4::date, current_date + $5::int))`, [collegeId, i.bookId, i.personId, due, set.loan_days]);
      return `${book.title} issued.`;
    });
    refresh();
    return { ok: msg };
  } catch (e) { return zerr(e) ?? fail(e); }
}

export async function returnBookAction(issueId: string, _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({ condition: z.enum(["good", "damaged", "lost"]), note: str(500), damageCharge: z.coerce.number().min(0).max(100000).optional().or(z.literal("")), finePaid: z.string().optional() }).parse(raw(form));
    if (i.condition !== "good" && !nul(i.note)) return { error: i.condition === "lost" ? "Say how the book was lost" : "Describe what happened to the book" };
    const msg = await campusTx(async (tx) => {
      const iss = (await tx.query<{ due_on: string; book_id: string; price: string | null; title: string; late: number }>(
        `select i.due_on::text, i.book_id, b.price::text, b.title, greatest(0, current_date - i.due_on) late from library.issues i join library.books b on b.id=i.book_id where i.id=$1 and i.college_id=$2 and i.returned_on is null for update of i`, [issueId, collegeId])).rows[0];
      if (!iss) throw new FormError("This book is already returned or not found");
      const rate = Number((await tx.query<{ f: string }>("select fine_per_day f from library.settings where college_id=$1", [collegeId])).rows[0]?.f ?? 2);
      const late = Number(iss.late);
      const lateFee = late * rate;
      let damage = i.damageCharge === "" || i.damageCharge === undefined ? 0 : Number(i.damageCharge);
      if (i.condition === "lost" && (i.damageCharge === "" || i.damageCharge === undefined)) damage = Number(iss.price ?? 0);
      await tx.query(`update library.issues set returned_on=current_date, late_days=$2, fine=$3, return_condition=$4, condition_note=$5, damage_charge=$6, fine_paid=$7 where id=$1`,
        [issueId, late, lateFee, i.condition, nul(i.note), damage, i.finePaid === "on" || lateFee + damage === 0]);
      if (i.condition === "lost") await tx.query("update library.books set copies = greatest(copies - 1, 0) where id=$1", [iss.book_id]);
      const total = lateFee + damage;
      return `${iss.title} returned${late ? ` ${late} days late` : " on time"}${i.condition !== "good" ? `, marked ${i.condition}` : ""}.${total ? ` Amount to collect: ₹${total.toLocaleString("en-IN")}.` : ""}`;
    });
    refresh();
    return { ok: msg };
  } catch (e) { return zerr(e) ?? fail(e); }
}

export async function saveLibrarySettingsAction(_p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({ finePerDay: z.coerce.number().min(0).max(1000), loanDays: z.coerce.number().int().min(1).max(180), maxBooks: z.coerce.number().int().min(1).max(50) }).parse(raw(form));
    await campusTx((tx) => tx.query("update library.settings set fine_per_day=$2, loan_days=$3, max_books=$4 where college_id=$1", [collegeId, i.finePerDay, i.loanDays, i.maxBooks]));
    refresh();
    return { ok: "Library rules saved." };
  } catch (e) { return zerr(e) ?? fail(e); }
}

export async function markFinePaidAction(issueId: string): Promise<void> {
  const { collegeId } = await campusAdmin();
  await campusTx((tx) => tx.query("update library.issues set fine_paid=true where id=$1 and college_id=$2", [issueId, collegeId]));
  refresh();
}
