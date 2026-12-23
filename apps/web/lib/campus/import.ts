import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { admitSchema, admitStudent, AdmitError } from "./admit";
import { FormError } from "./auth";
import { addStaff } from "./staff";
import { csvEscape } from "./csv";

export type ImportKind = "students" | "staff" | "books" | "vendors";
export interface Dataset { kind: ImportKind; label: string; money: boolean; columns: { key: string; required?: boolean; hint: string }[]; sample: string[] }

export const DATASETS: Dataset[] = [
  { kind: "students", label: "Students", money: false, sample: ["Aarav", "Sharma", "9876543210", "aarav@example.com", "male", "2008-05-14", "Rakesh Sharma", "Meena Sharma", "9876500000", "B.Tech CSE", "2026-27", "26CSE101", "", "", "", ""],
    columns: [{ key: "first_name", required: true, hint: "First name" }, { key: "surname", required: true, hint: "Surname" }, { key: "mobile", required: true, hint: "10-digit mobile" }, { key: "email", hint: "Email" }, { key: "gender", required: true, hint: "male, female or other" }, { key: "date_of_birth", hint: "YYYY-MM-DD" }, { key: "father_name", required: true, hint: "Father's name" }, { key: "mother_name", required: true, hint: "Mother's name" }, { key: "parent_mobile", hint: "Parent's mobile" }, { key: "branch", required: true, hint: "Programme name or code, as in Campus OS" }, { key: "academic_year", required: true, hint: "For example 2026-27" }, { key: "roll_no", hint: "Leave blank if not issued yet" }, { key: "hostel_block", hint: "Only for hostel students" }, { key: "room_no", hint: "Only for hostel students" }, { key: "bus_route", hint: "Route name, if on the college bus" }, { key: "bus_stop", hint: "Stop name, if on the college bus" }] },
  { kind: "staff", label: "Staff", money: false, sample: ["Ravi", "Kumar", "ravi@example.com", "9876543210", "teaching", "Assistant Professor", "Computer Science and Engineering", "M.Tech", "2024-07-01", "faculty"],
    columns: [{ key: "first_name", required: true, hint: "First name" }, { key: "surname", required: true, hint: "Surname" }, { key: "email", required: true, hint: "Login email" }, { key: "mobile", hint: "10-digit mobile" }, { key: "kind", required: true, hint: "teaching or non_teaching" }, { key: "designation", required: true, hint: "Designation" }, { key: "department", hint: "Department name" }, { key: "qualification", hint: "Qualification" }, { key: "joined_on", hint: "YYYY-MM-DD" }, { key: "role_code", required: true, hint: "faculty, hod, clerk, accountant, librarian…" }] },
  { kind: "books", label: "Library books", money: false, sample: ["Operating System Concepts", "Silberschatz", "9781119800361", "Computer Science", "Wiley", "5", "850", "2026-06-10", "Wiley India", "Main library, Rack C", "C-12"],
    columns: [{ key: "title", required: true, hint: "Title" }, { key: "author", hint: "Author" }, { key: "isbn", hint: "ISBN. Existing ISBNs get the copies added" }, { key: "category", hint: "Category" }, { key: "publisher", hint: "Publisher" }, { key: "copies", required: true, hint: "Copies bought" }, { key: "price", hint: "Price per copy" }, { key: "purchased_on", hint: "YYYY-MM-DD" }, { key: "vendor", hint: "Bought from" }, { key: "location", required: true, hint: "Room or rack" }, { key: "shelf", hint: "Shelf" }] },
  { kind: "vendors", label: "Vendors", money: true, sample: ["Sri Lakshmi Traders", "Ramesh", "9876543210", "ramesh@example.com", "37ABCDE1234F1Z5", "Visakhapatnam", ""],
    columns: [{ key: "name", required: true, hint: "Vendor name" }, { key: "contact_person", hint: "Contact person" }, { key: "phone", hint: "Phone" }, { key: "email", hint: "Email" }, { key: "gstin", hint: "15-character GSTIN" }, { key: "address", hint: "Address" }, { key: "notes", hint: "Notes" }] },
];
export const datasetOf = (k: string) => DATASETS.find((d) => d.kind === k);
export const templateCsv = (d: Dataset) => [d.columns.map((c) => c.key).join(","), d.sample.map(csvEscape).join(",")].join("\n") + "\n";

export interface RowResult { row: number; ok: boolean; message: string }
const nul = (v?: string) => (v && v.trim() ? v.trim() : null);

/** Runs every row in its own savepoint. Failed rows are reported and skipped; the caller commits or rolls back the whole transaction. */
export async function importRows(tx: PoolClient, kind: ImportKind, collegeId: string, rows: Record<string, string>[]): Promise<RowResult[]> {
  const out: RowResult[] = [];
  const programs = (await tx.query<{ id: string; name: string; code: string }>("select id, name, code from acad.programs where college_id=$1", [collegeId])).rows;
  const years = (await tx.query<{ id: string; label: string }>("select id, label from acad.academic_years where college_id=$1", [collegeId])).rows;
  const depts = (await tx.query<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1", [collegeId])).rows;
  const low = (s: string) => s.trim().toLowerCase();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], n = i + 2;
    await tx.query("savepoint row_sp");
    try {
      let msg = "";
      if (kind === "students") {
        const p = programs.find((x) => low(x.name) === low(r.branch ?? "") || low(x.code) === low(r.branch ?? ""));
        if (!p) throw new FormError(`Branch "${r.branch}" is not in Campus OS. Use the programme name or code exactly.`);
        const y = years.find((x) => low(x.label) === low(r.academic_year ?? ""));
        if (!y) throw new FormError(`Academic year "${r.academic_year}" is not in Campus OS`);
        const hostel = !!nul(r.hostel_block), bus = !!nul(r.bus_route);
        const input = admitSchema.parse({ firstName: r.first_name, surname: r.surname, mobile: r.mobile, email: r.email ?? "", dob: r.date_of_birth ?? "", gender: low(r.gender ?? ""), fatherName: r.father_name, motherName: r.mother_name, parentMobile: r.parent_mobile ?? "",
          programId: p.id, academicYearId: y.id, sectionId: "", rollNo: r.roll_no ?? "", residence: hostel ? "hostel" : "day_scholar", hostelBlock: r.hostel_block ?? "", roomNo: r.room_no ?? "", transport: bus ? "college_bus" : "none", busRoute: r.bus_route ?? "", busStop: r.bus_stop ?? "" });
        const a = await admitStudent(tx, collegeId, (await tx.query<{ v: string }>("select current_setting('app.user_id') v")).rows[0].v, input);
        msg = `Admitted as ${a.admissionNo}`;
      } else if (kind === "staff") {
        const d = nul(r.department) ? depts.find((x) => low(x.name) === low(r.department)) : null;
        if (nul(r.department) && !d) throw new FormError(`Department "${r.department}" is not in Campus OS`);
        const i2 = z.object({ firstName: z.string().min(1, "First name is missing"), surname: z.string().min(1, "Surname is missing"), email: z.string().email("Email is not valid"), kind: z.enum(["teaching", "non_teaching"], { message: "Kind must be teaching or non_teaching" }), designation: z.string().min(2, "Designation is missing"), roleCode: z.string().regex(/^[a-z_]{2,40}$/, "Role code is not valid") }).parse({ firstName: r.first_name, surname: r.surname, email: r.email, kind: r.kind, designation: r.designation, roleCode: r.role_code });
        const s = await addStaff(tx, collegeId, { ...i2, mobile: r.mobile, departmentId: d?.id ?? null, qualification: nul(r.qualification), joinedOn: /^\d{4}-\d{2}-\d{2}$/.test(r.joined_on ?? "") ? r.joined_on : null });
        msg = `Added as ${s.employeeNo}`;
      } else if (kind === "books") {
        const b = z.object({ title: z.string().min(2, "Title is missing"), copies: z.coerce.number().int().min(1, "Copies must be at least 1"), location: z.string().min(1, "Where it is kept is missing"), price: z.coerce.number().min(0).optional().or(z.literal("")) }).parse({ title: r.title, copies: r.copies, location: r.location, price: r.price ?? "" });
        const isbn = nul(r.isbn) ?? `LIB-${randomUUID().slice(0, 8).toUpperCase()}`;
        const ex = nul(r.isbn) ? (await tx.query<{ id: string }>("select id from library.books where college_id=$1 and isbn=$2", [collegeId, isbn])).rows[0] : null;
        if (ex) { await tx.query("update library.books set copies=copies+$2 where id=$1", [ex.id, b.copies]); msg = `Added ${b.copies} copies to an existing title`; }
        else { await tx.query(`insert into library.books (college_id, isbn, title, author, category, copies, shelf, publisher, purchased_on, price, vendor, location) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [collegeId, isbn, b.title, nul(r.author) ?? "Unknown", nul(r.category) ?? "General", b.copies, nul(r.shelf), nul(r.publisher), /^\d{4}-\d{2}-\d{2}$/.test(r.purchased_on ?? "") ? r.purchased_on : null, b.price === "" || b.price === undefined ? null : b.price, nul(r.vendor), b.location]); msg = "Added to the catalogue"; }
      } else {
        const v = z.object({ name: z.string().min(2, "Vendor name is missing"), email: z.string().email("Email is not valid").optional().or(z.literal("")), gstin: z.string().toUpperCase().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "GSTIN must be 15 characters").optional().or(z.literal("")) }).parse({ name: r.name, email: r.email ?? "", gstin: r.gstin ?? "" });
        await tx.query("insert into fin.vendors (college_id, name, contact_person, phone, email, gstin, address, notes) values ($1,$2,$3,$4,$5,$6,$7,$8)", [collegeId, v.name, nul(r.contact_person), nul(r.phone), nul(v.email), nul(v.gstin), nul(r.address), nul(r.notes)]);
        msg = "Added";
      }
      await tx.query("release savepoint row_sp");
      out.push({ row: n, ok: true, message: msg });
    } catch (e) {
      await tx.query("rollback to savepoint row_sp");
      const m = e instanceof z.ZodError ? e.issues[0].message : e instanceof FormError || e instanceof AdmitError ? e.message : e instanceof Error && /duplicate key|vendors_name_per_college/.test(e.message) ? "This record already exists" : "This row could not be imported";
      out.push({ row: n, ok: false, message: m });
    }
  }
  return out;
}
