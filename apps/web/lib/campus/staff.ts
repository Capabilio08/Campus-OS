import "server-only";
import type { PoolClient } from "pg";
import { FormError } from "./auth";
import { encryptPii, normalisePhone } from "./pii";

export interface StaffInput { firstName: string; surname: string; email: string; mobile?: string; kind: "teaching" | "non_teaching"; designation: string; departmentId?: string | null; qualification?: string | null; joinedOn?: string | null; roleCode: string }

/** Adds a staff member the way the ERP does: register_member for the login record and role, then the hr.staff row. The caller has set app.college_id and app.user_id. */
export async function addStaff(tx: PoolClient, collegeId: string, i: StaffInput): Promise<{ id: string; employeeNo: string }> {
  let phone: string | null = null;
  if (i.mobile?.trim()) { try { phone = normalisePhone(i.mobile); } catch (e) { throw new FormError((e as Error).message); } }
  if ((await tx.query("select 1 from platform.users where lower(email)=lower($1)", [i.email])).rowCount) throw new FormError("Someone with this email address is already registered");
  const userId = (await tx.query<{ id: string }>("select gen_random_uuid() id")).rows[0].id;
  await tx.query("select platform.register_member($1, $2, $3, $4)", [userId, i.email, `${i.firstName} ${i.surname}`, i.roleCode]);
  const prefix = i.kind === "teaching" ? "T" : "N";
  const next = Number((await tx.query<{ n: string }>(`select coalesce(max(substring(employee_no from '[0-9]+$')::int),0)+1 n from hr.staff where college_id=$1 and employee_no like $2`, [collegeId, `${prefix}%`])).rows[0].n);
  const empNo = `${prefix}${String(next).padStart(4, "0")}`;
  const id = (await tx.query<{ id: string }>(
    `insert into hr.staff (college_id, user_id, employee_no, kind, department_id, designation, qualification, joined_on, phone_enc) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [collegeId, userId, empNo, i.kind, i.departmentId ?? null, i.designation, i.qualification ?? null, i.joinedOn ?? null, phone ? encryptPii(phone) : null])).rows[0].id;
  return { id, employeeNo: empNo };
}
