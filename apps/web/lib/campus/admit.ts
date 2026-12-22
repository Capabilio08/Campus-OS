import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { blindIndex, encryptPii, normalisePhone } from "./pii";

export class AdmitError extends Error {}

const text = (max: number) => z.string().trim().max(max);
export const admitSchema = z.object({
  firstName: text(80).min(1, "Enter the first name"),
  surname: text(80).min(1, "Enter the surname"),
  mobile: z.string().min(1, "Enter the mobile number"),
  email: text(160).email("Enter a valid email address").or(z.literal("")).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date of birth").or(z.literal("")).optional(),
  gender: z.enum(["female", "male", "other"]),
  fatherName: text(160).min(1, "Enter the father's name"),
  motherName: text(160).min(1, "Enter the mother's name"),
  parentMobile: z.string().optional(),
  programId: z.string().uuid("Choose a branch"),
  academicYearId: z.string().uuid("Choose the academic year"),
  sectionId: z.string().uuid().or(z.literal("")).optional(),
  rollNo: text(30).optional(),
  residence: z.enum(["day_scholar", "hostel"]),
  hostelBlock: text(60).optional(),
  roomNo: text(20).optional(),
  transport: z.enum(["none", "college_bus", "own_vehicle"]),
  busRoute: text(120).optional(),
  busStop: text(120).optional(),
});
export type AdmitInput = z.infer<typeof admitSchema>;

const pad = (n: number, w: number) => String(n).padStart(w, "0");

/**
 * Direct admission: the office already has the student, so the application is recorded as enrolled in one step
 * (same rows the ERP's submit, verify, offer, accept, enrol path ends with). All in the caller's transaction.
 */
export async function admitStudent(tx: PoolClient, collegeId: string, actorId: string, input: AdmitInput): Promise<{ studentId: string; admissionNo: string; applicationNo: string }> {
  const phone = (() => { try { return normalisePhone(input.mobile); } catch (e) { throw new AdmitError((e as Error).message); } })();
  const parentPhone = input.parentMobile?.trim() ? (() => { try { return normalisePhone(input.parentMobile!); } catch (e) { throw new AdmitError(`Parent: ${(e as Error).message}`); } })() : null;
  const fullName = `${input.firstName} ${input.surname}`;
  const rollNo = input.rollNo?.trim() ? input.rollNo.trim().toUpperCase() : null;

  const prog = (await tx.query<{ code: string }>("select code from acad.programs where id=$1 and college_id=$2", [input.programId, collegeId])).rows[0];
  if (!prog) throw new AdmitError("That branch does not belong to this college");
  const year = (await tx.query<{ label: string }>("select label from acad.academic_years where id=$1 and college_id=$2", [input.academicYearId, collegeId])).rows[0];
  if (!year) throw new AdmitError("That academic year does not belong to this college");
  let semester: number | null = null;
  if (input.sectionId) {
    const sec = (await tx.query<{ semester: number }>("select semester from acad.sections where id=$1 and college_id=$2 and program_id=$3 and academic_year_id=$4", [input.sectionId, collegeId, input.programId, input.academicYearId])).rows[0];
    if (!sec) throw new AdmitError("That class does not belong to the chosen branch and year");
    semester = sec.semester;
  }
  if (rollNo) {
    const taken = (await tx.query<{ full_name: string }>("select full_name from sis.students where college_id=$1 and upper(roll_no)=$2", [collegeId, rollNo])).rows[0];
    if (taken) throw new AdmitError(`Roll number ${rollNo} already belongs to ${taken.full_name}`);
  }
  if (input.transport === "college_bus" && (!input.busRoute || !input.busStop)) throw new AdmitError("Choose the bus route and stop");
  const hostelAssigned = input.residence === "hostel" && Boolean(input.hostelBlock && input.roomNo);

  const phoneEnc = encryptPii(phone);
  const phoneIdx = blindIndex(phone);
  const appCounter = await tx.query<{ last_no: number }>(
    `insert into adm.application_counters(college_id, academic_year_id, last_no) values ($1,$2,1)
     on conflict (college_id, academic_year_id) do update set last_no = adm.application_counters.last_no + 1 returning last_no`, [collegeId, input.academicYearId]);
  const applicationNo = `APP-${year.label}-${pad(appCounter.rows[0].last_no, 4)}`;
  let applicationId: string;
  try {
    applicationId = (await tx.query<{ id: string }>(
      `insert into adm.applications (college_id, academic_year_id, program_id, application_no, applicant_name, email, phone_enc, phone_bidx, dob, gender,
         father_name, mother_name, parent_phone_enc, created_by, roll_no, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'enrolled') returning id`,
      [collegeId, input.academicYearId, input.programId, applicationNo, fullName, input.email || null, phoneEnc, phoneIdx, input.dob || null, input.gender,
        input.fatherName, input.motherName, parentPhone ? encryptPii(parentPhone) : null, actorId, rollNo])).rows[0].id;
  } catch (e) {
    if (e instanceof Error && /applications_one_per_phone|duplicate key/i.test(e.message)) throw new AdmitError("This mobile number already has an application for this branch and year");
    throw e;
  }
  await tx.query(`insert into adm.application_events(college_id, application_id, from_status, to_status, actor_id, note) values ($1,$2,null,'enrolled',$3,'Direct admission by the office')`, [collegeId, applicationId, actorId]);

  const adm = await tx.query<{ last_no: number }>(
    `insert into sis.admission_counters(college_id, academic_year_id, program_id, last_no) values ($1,$2,$3,1)
     on conflict (college_id, academic_year_id, program_id) do update set last_no = sis.admission_counters.last_no + 1 returning last_no`, [collegeId, input.academicYearId, input.programId]);
  const admissionNo = `${year.label.slice(2, 4)}${prog.code}${pad(adm.rows[0].last_no, 4)}`;
  const studentId = (await tx.query<{ id: string }>(
    `insert into sis.students (college_id, admission_no, full_name, email, phone_enc, phone_bidx, dob, gender, program_id, academic_year_id, application_id, roll_no)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
    [collegeId, admissionNo, fullName, input.email || null, phoneEnc, phoneIdx, input.dob || null, input.gender, input.programId, input.academicYearId, applicationId, rollNo])).rows[0].id;

  await tx.query(`insert into sis.guardians(college_id, student_id, name, relation, phone_enc) values ($1,$2,$3,'father',$4), ($1,$2,$5,'mother',null)`,
    [collegeId, studentId, input.fatherName, parentPhone ? encryptPii(parentPhone) : null, input.motherName]);
  if (input.sectionId && semester) {
    await tx.query(`insert into acad.section_students(college_id, section_id, student_id, academic_year_id, semester) values ($1,$2,$3,$4,$5)`, [collegeId, input.sectionId, studentId, input.academicYearId, semester]);
  }
  await tx.query(
    `insert into campus.student_services(college_id, student_id, residence, hostel_block, room_no, transport, bus_route, bus_stop) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [collegeId, studentId, hostelAssigned ? "hostel" : input.residence === "hostel" ? "day_scholar" : input.residence, hostelAssigned ? input.hostelBlock : null, hostelAssigned ? input.roomNo : null,
      input.transport, input.transport === "college_bus" ? input.busRoute : null, input.transport === "college_bus" ? input.busStop : null]);
  if (input.residence === "hostel") {
    const floorGuess = input.roomNo && /^\d{3,4}/.test(input.roomNo) ? Number(input.roomNo[0]) : null;
    await tx.query(
      `insert into campus_ops.hostel_requests (college_id, student_id, preferred_block, allocated_block, allocated_floor, allocated_room, entry_date, status, source, notes)
       values ($1,$2,$3,$4,$5,$6,current_date,$7,'admission',$8)`,
      [
        collegeId,
        studentId,
        input.hostelBlock || null,
        hostelAssigned ? input.hostelBlock : null,
        hostelAssigned ? floorGuess : null,
        hostelAssigned ? input.roomNo : null,
        hostelAssigned ? "approved" : "pending",
        hostelAssigned ? "Room assigned at admission" : "Referred from Admissions for Hostel Admin room allotment",
      ]
    );
  }
  await tx.query(`insert into sis.student_events(college_id, student_id, kind, actor_id, note) values ($1,$2,'enrolled',$3,$4)`, [collegeId, studentId, actorId, `Direct admission ${applicationNo}${input.residence === "hostel" && !hostelAssigned ? " · referred to Hostel Admin" : ""}`]);
  if (input.transport === "college_bus" && input.busRoute) {
    const rt = (
      await tx.query<{ vehicle_no: string | null; driver_name: string | null; driver_phone: string | null }>(
        "select vehicle_no, driver_name, driver_phone from transport.routes where college_id=$1 and name=$2 limit 1",
        [collegeId, input.busRoute]
      )
    ).rows[0];
    await tx.query(
      `insert into sis.student_events(college_id, student_id, kind, actor_id, note) values ($1,$2,'bus_assigned',$3,$4)`,
      [
        collegeId,
        studentId,
        actorId,
        `Bus assigned at admission: ${input.busRoute}${rt?.vehicle_no ? ` (${rt.vehicle_no})` : ""} · Stop: ${input.busStop ?? "—"}${rt?.driver_name ? ` · Driver: ${rt.driver_name}` : ""}`,
      ]
    );
  }
  return { studentId, admissionNo, applicationNo };
}
