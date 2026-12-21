import type { Tx } from '../../platform/tenant-tx';

/** The student record of the signed-in login, or null when the caller is not a student. */
export async function ownStudent(tx: Tx): Promise<string | null> {
  return (await tx.query<{ id: string | null }>('select platform.current_student_id() as id')).rows[0]!.id;
}

/** Creates (or finds) the login for a student from their admission email and links it. Idempotent. */
export async function grantStudentLogin(tx: Tx, studentId: string): Promise<string> {
  return (await tx.query<{ id: string }>('select platform.grant_student_login($1) as id', [studentId])).rows[0]!.id;
}

export interface PortalPayment { id: string; amount: number; method: string; reference: string | null; status: string; paid_at: string; fee: string | null }

/** The signed-in student's payments, newest first (the database already limits the rows to their own). */
export async function ownPayments(tx: Tx): Promise<PortalPayment[]> {
  return (await tx.query<PortalPayment>(
    `select p.id, p.amount::float8 as amount, p.method, p.reference, p.status, p.paid_at::text, l.description as fee
       from fin.payments p left join fin.fee_ledger l on l.id = p.ledger_id order by p.paid_at desc limit 200`)).rows;
}
