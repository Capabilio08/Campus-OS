"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusQueryParams, campusTx } from "@/lib/campus/db";
import { decryptPii } from "@/lib/campus/pii-read";
import { normalisePhone } from "@/lib/campus/pii";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { createServiceClient } from "@/lib/supabase/service";
import { notify } from "@/lib/notifications/notify";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date").or(z.literal("")).optional();
const str = (n: number) => z.string().trim().max(n).optional();
const raw = (f: FormData) => Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
const nul = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
const refresh = (id?: string) => { revalidatePath("/org/campus/transport", "layout"); if (id) revalidatePath(`/org/campus/transport/routes/${id}`); };

const vehicleSchema = z.object({
  name: z.string().trim().min(2, "Give the route a name").max(80),
  vehicleNo: z.string().trim().min(4, "Enter the vehicle registration number").max(20),
  makeModel: str(80), fuelType: z.enum(["", "diesel", "petrol", "cng", "electric"]).optional(),
  capacity: z.coerce.number().int().min(1, "Enter the seating capacity").max(200),
  odometerKm: z.coerce.number().int().min(0).max(5_000_000).optional().or(z.literal("")),
  driverStaffId: z.string().uuid().or(z.literal("")).optional(), driverName: str(80), driverPhone: str(20),
  insuranceExpiry: date, insuranceRef: str(60), fitnessExpiry: date, fitnessRef: str(60),
});

async function driverFields(tx: { query: (sql: string, p: unknown[]) => Promise<{ rows: { full_name: string; phone_enc: string | null }[] }> }, collegeId: string, i: z.infer<typeof vehicleSchema>) {
  let phone: string | null = null;
  if (nul(i.driverPhone)) { try { phone = normalisePhone(i.driverPhone!); } catch { throw new FormError("Enter a 10-digit driver mobile number"); } }
  if (i.driverStaffId) {
    const s = (await tx.query("select u.full_name, h.phone_enc from hr.staff h join platform.users u on u.id=h.user_id where h.id=$1 and h.college_id=$2", [i.driverStaffId, collegeId])).rows[0];
    if (!s) throw new FormError("That driver is not on the staff list");
    return { staffId: i.driverStaffId, name: s.full_name, phone: phone ?? decryptPii(s.phone_enc) };
  }
  return { staffId: null, name: nul(i.driverName), phone };
}

export async function createRouteAction(_p: FormState, form: FormData): Promise<FormState> {
  let id: string;
  try {
    const { collegeId } = await campusAdmin();
    const i = vehicleSchema.parse(raw(form));
    id = await campusTx(async (tx) => {
      const d = await driverFields(tx as never, collegeId, i);
      const r = await tx.query<{ id: string }>(
        `insert into transport.routes (college_id, name, vehicle_no, driver_name, driver_phone, driver_staff_id, capacity, insurance_expiry, insurance_ref, fitness_expiry, fitness_ref, make_model, fuel_type, odometer_km)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
        [collegeId, i.name, i.vehicleNo.toUpperCase(), d.name, d.phone, d.staffId, i.capacity, nul(i.insuranceExpiry), nul(i.insuranceRef), nul(i.fitnessExpiry), nul(i.fitnessRef), nul(i.makeModel), nul(i.fuelType), i.odometerKm === "" || i.odometerKm === undefined ? null : i.odometerKm]);
      return r.rows[0].id;
    });
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    if (e instanceof Error && /routes_college_id_name_key/.test(e.message)) return { error: "A route with that name already exists" };
    return fail(e);
  }
  refresh();
  redirect(`/org/campus/transport/routes/${id}`);
}

export async function updateVehicleAction(routeId: string, _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = vehicleSchema.omit({ name: true }).parse(raw(form));
    await campusTx(async (tx) => {
      const d = await driverFields(tx as never, collegeId, { ...i, name: "x" } as never);
      const r = await tx.query(
        `update transport.routes set vehicle_no=$3, driver_name=$4, driver_phone=$5, driver_staff_id=$6, capacity=$7, insurance_expiry=$8, insurance_ref=$9, fitness_expiry=$10, fitness_ref=$11, make_model=$12, fuel_type=$13, odometer_km=$14
          where id=$1 and college_id=$2`,
        [routeId, collegeId, i.vehicleNo.toUpperCase(), d.name, d.phone, d.staffId, i.capacity, nul(i.insuranceExpiry), nul(i.insuranceRef), nul(i.fitnessExpiry), nul(i.fitnessRef), nul(i.makeModel), nul(i.fuelType), i.odometerKm === "" || i.odometerKm === undefined ? null : i.odometerKm]);
      if (r.rowCount === 0) throw new FormError("Route not found");
    });
    refresh(routeId);
    return { ok: "Vehicle details saved." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function addStopAction(routeId: string, _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({ name: z.string().trim().min(2, "Name the stop").max(80), pickupTime: z.string().regex(/^\d{2}:\d{2}$/, "Enter the pickup time").or(z.literal("")) }).parse(raw(form));
    await campusQueryParams(
      `insert into transport.stops (college_id, route_id, name, seq, pickup_time)
       select $1, r.id, $3, coalesce((select max(seq) from transport.stops where route_id=r.id),0)+1, nullif($4,'')::time from transport.routes r where r.id=$2 and r.college_id=$1`,
      [collegeId, routeId, i.name, i.pickupTime]);
    refresh(routeId);
    return { ok: `${i.name} added to the route.` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

/** Rename a stop or change its pickup time. Riders are matched to a stop by its name, so a rename moves them along with it. */
export async function updateStopAction(routeId: string, stopId: string, _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({ name: z.string().trim().min(2, "Name the stop").max(80), pickupTime: z.string().regex(/^\d{2}:\d{2}$/, "Enter the pickup time").or(z.literal("")) }).parse(raw(form));
    await campusTx(async (tx) => {
      const s = (await tx.query<{ name: string; route: string }>("select s.name, r.name route from transport.stops s join transport.routes r on r.id=s.route_id where s.id=$1 and s.route_id=$2 and s.college_id=$3", [stopId, routeId, collegeId])).rows[0];
      if (!s) throw new FormError("That stop was not found.");
      if (i.name !== s.name && (await tx.query("select 1 from transport.stops where route_id=$1 and lower(name)=lower($2) and id<>$3", [routeId, i.name, stopId])).rowCount) throw new FormError("This route already has a stop with that name.");
      await tx.query("update transport.stops set name=$2, pickup_time=nullif($3,'')::time where id=$1", [stopId, i.name, i.pickupTime]);
      if (i.name !== s.name) await tx.query("update campus.student_services set bus_stop=$4 where college_id=$1 and transport='college_bus' and bus_route=$2 and bus_stop=$3", [collegeId, s.route, s.name, i.name]);
    });
    refresh(routeId);
    return { ok: "Stop updated." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

/** Move a stop one place earlier or later on the route. */
export async function moveStopAction(routeId: string, stopId: string, dir: "up" | "down"): Promise<void> {
  const { collegeId } = await campusAdmin();
  await campusTx(async (tx) => {
    const list = (await tx.query<{ id: string; seq: number }>("select id, seq from transport.stops where route_id=$1 and college_id=$2 order by seq, name", [routeId, collegeId])).rows;
    const at = list.findIndex((x) => x.id === stopId), to = dir === "up" ? at - 1 : at + 1;
    if (at < 0 || to < 0 || to >= list.length) return;
    // renumber the whole route so the order stays clean even if earlier numbers had gaps
    const order = list.map((x) => x.id); [order[at], order[to]] = [order[to], order[at]];
    for (const [n, id] of order.entries()) await tx.query("update transport.stops set seq=$2 where id=$1", [id, n + 1]);
  });
  refresh(routeId);
}

export async function removeStopAction(routeId: string, stopId: string): Promise<void> {
  const { collegeId } = await campusAdmin();
  await campusTx(async (tx) => {
    const s = (await tx.query<{ name: string; route: string }>("select s.name, r.name route from transport.stops s join transport.routes r on r.id=s.route_id where s.id=$1 and s.college_id=$2 and s.route_id=$3", [stopId, collegeId, routeId])).rows[0];
    if (!s) return;
    const used = await tx.query("select 1 from campus.student_services where college_id=$1 and bus_route=$2 and bus_stop=$3 and transport='college_bus' limit 1", [collegeId, s.route, s.name]);
    const staff = await tx.query("select 1 from transport.staff_riders where stop_id=$1 limit 1", [stopId]);
    if (used.rowCount || staff.rowCount) throw new FormError("Riders still use this stop. Move them first.");
    await tx.query("delete from transport.stops where id=$1", [stopId]);
  });
  refresh(routeId);
}

export async function assignRiderAction(routeId: string, _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId, institutionId, actorId } = await campusAdmin();
    const { user } = await requireAuthedUser();
    const i = z.object({ kind: z.enum(["student", "staff"]), personId: z.string().uuid("Choose the person from the list"), stopId: z.string().uuid("Choose the stop") }).parse(raw(form));
    const info = await campusTx(async (tx) => {
      const route = (await tx.query<{ name: string; vehicle_no: string | null; driver_name: string | null; driver_phone: string | null; capacity: number }>(
        "select name, vehicle_no, driver_name, driver_phone, capacity from transport.routes where id=$1 and college_id=$2 for update",
        [routeId, collegeId]
      )).rows[0];
      if (!route) throw new FormError("Route not found");
      const stop = (await tx.query<{ name: string; pickup_time: string | null }>(
        "select name, to_char(pickup_time,'HH24:MI') pickup_time from transport.stops where id=$1 and route_id=$2 and college_id=$3",
        [i.stopId, routeId, collegeId]
      )).rows[0];
      if (!stop) throw new FormError("That stop is not on this route");
      const seated = (await tx.query<{ n: string }>(
        `select ((select count(*) from campus.student_services where college_id=$1 and transport='college_bus' and bus_route=$2) + (select count(*) from transport.staff_riders where route_id=$3)) n`, [collegeId, route.name, routeId])).rows[0].n;
      if (Number(seated) >= route.capacity) throw new FormError(`This bus is full (${route.capacity} seats)`);
      if (i.kind === "student") {
        const stu = (await tx.query<{ email: string | null }>("select email from sis.students where id=$1 and college_id=$2", [i.personId, collegeId])).rows[0];
        if (!stu) throw new FormError("Student not found");
        await tx.query(
          `insert into campus.student_services (college_id, student_id, residence, transport, bus_route, bus_stop) values ($1,$2,'day_scholar','college_bus',$3,$4)
           on conflict (student_id) do update set transport='college_bus', bus_route=$3, bus_stop=$4`, [collegeId, i.personId, route.name, stop.name]);
        await tx.query(
          `insert into sis.student_events (college_id, student_id, kind, actor_id, note)
           values ($1,$2,'bus_assigned',$3,$4)`,
          [collegeId, i.personId, actorId, `Assigned to ${route.name}${route.vehicle_no ? ` (${route.vehicle_no})` : ""} · Stop: ${stop.name}${stop.pickup_time ? ` (${stop.pickup_time})` : ""}`]
        );
        return { email: stu.email, route, stop };
      } else {
        const ok = (await tx.query("select 1 from hr.staff where id=$1 and college_id=$2", [i.personId, collegeId])).rowCount;
        if (!ok) throw new FormError("Staff member not found");
        await tx.query(
          `insert into transport.staff_riders (college_id, staff_id, route_id, stop_id) values ($1,$2,$3,$4)
           on conflict (college_id, staff_id) do update set route_id=$3, stop_id=$4`, [collegeId, i.personId, routeId, i.stopId]);
        return null;
      }
    });
    if (info?.email) {
      try {
        const service = createServiceClient();
        const { data: profile } = await service.from("profiles").select("id").ilike("email", info.email).maybeSingle();
        if (profile) {
          await notify(service, {
            userIds: [profile.id],
            type: "bus_assigned",
            title: `Bus assigned: ${info.route.name}${info.route.vehicle_no ? ` (${info.route.vehicle_no})` : ""}`,
            body: `Stop: ${info.stop.name}${info.stop.pickup_time ? ` at ${info.stop.pickup_time}` : ""}. Driver: ${info.route.driver_name ?? "TBA"}${info.route.driver_phone ? ` (${info.route.driver_phone})` : ""}.`,
            href: "/services?tab=transport",
            actorId: user.id,
            institutionId,
            dedupeKey: `bus-assign:${routeId}:${i.personId}:${info.stop.name}`,
          });
        }
      } catch {
        // Non-fatal
      }
    }
    refresh(routeId);
    revalidatePath("/services");
    return { ok: "Rider added to the bus." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function removeRiderAction(routeId: string, kind: "student" | "staff", personId: string): Promise<void> {
  const { collegeId } = await campusAdmin();
  if (kind === "student") await campusQueryParams("update campus.student_services set transport='none', bus_route=null, bus_stop=null where student_id=$1 and college_id=$2", [personId, collegeId]);
  else await campusQueryParams("delete from transport.staff_riders where staff_id=$1 and college_id=$2", [personId, collegeId]);
  refresh(routeId);
}

export async function addMaintenanceAction(routeId: string, _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      kind: z.enum(["fuel", "service", "repair", "tyres", "other"]), onDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date"),
      cost: z.coerce.number().min(0).optional().or(z.literal("")), odometerKm: z.coerce.number().int().min(0).optional().or(z.literal("")),
      litres: z.coerce.number().min(0).optional().or(z.literal("")), nextServiceDue: date, note: str(500),
    }).parse(raw(form));
    const n = (v: unknown) => (v === "" || v === undefined ? null : v);
    await campusTx(async (tx) => {
      const ok = (await tx.query("select 1 from transport.routes where id=$1 and college_id=$2", [routeId, collegeId])).rowCount;
      if (!ok) throw new FormError("Route not found");
      await tx.query(`insert into transport.maintenance_log (college_id, route_id, kind, on_date, cost, odometer_km, litres, note) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [collegeId, routeId, i.kind, i.onDate, n(i.cost), n(i.odometerKm), n(i.litres), nul(i.note)]);
      if (i.kind === "service") await tx.query(`update transport.routes set last_service_on=$2, next_service_due=coalesce($3::date, next_service_due), odometer_km=coalesce($4::int, odometer_km) where id=$1`, [routeId, i.onDate, nul(i.nextServiceDue), n(i.odometerKm)]);
      else if (n(i.odometerKm) !== null) await tx.query(`update transport.routes set odometer_km=greatest(coalesce(odometer_km,0), $2) where id=$1`, [routeId, i.odometerKm]);
    });
    refresh(routeId);
    return { ok: "Entry added to the log." };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}

export async function savePaperAction(routeId: string, _p: FormState, form: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({ name: z.string().trim().min(2, "Name the document").max(60), expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the expiry date"), reference: str(60) }).parse(raw(form));
    const u = await campusQueryParams("update transport.route_papers set expires_on=$4, reference=$5, updated_at=now() where route_id=$1 and college_id=$2 and lower(name)=lower($3) returning id", [routeId, collegeId, i.name, i.expiresOn, nul(i.reference)]);
    if (u.length === 0) await campusQueryParams("insert into transport.route_papers (college_id, route_id, name, expires_on, reference) select $1, id, $3, $4, $5 from transport.routes where id=$2 and college_id=$1", [collegeId, routeId, i.name, i.expiresOn, nul(i.reference)]);
    refresh(routeId);
    return { ok: `${i.name} saved.` };
  } catch (e) {
    return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e);
  }
}
