"use server";

import { revalidatePath } from "next/cache";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getOrgContext } from "@/lib/org/context";
import { admitSchema, admitStudent, AdmitError } from "@/lib/campus/admit";
import { campusCollegeId, campusQueryParams, campusTx } from "@/lib/campus/db";
import { createServiceClient } from "@/lib/supabase/service";
import { notify } from "@/lib/notifications/notify";

export interface AdmitState { error?: string; fieldErrors?: Record<string, string>; done?: { studentId: string; name: string; admissionNo: string; applicationNo: string } }

/** Only a principal or vice principal admits students. The college comes from the member's own institution, never from the form. */
export async function admitAction(_prev: AdmitState, form: FormData): Promise<AdmitState> {
  const { supabase, user } = await requireAuthedUser();
  const ctx = await getOrgContext(supabase, user.id);
  if (!ctx || ctx.kind !== "admin") return { error: "Only the principal or vice principal can admit students." };
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) return { error: "This college has no Campus OS records linked yet." };

  const parsed = admitSchema.safeParse(Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""])));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Check the highlighted fields.", fieldErrors };
  }
  const email = user.email ?? "";
  const actorRow = (await campusQueryParams<{ id: string }>("select id from platform.users where lower(email)=lower($1) limit 1", [email]))[0];
  if (!actorRow) return { error: "Your login is not linked to a Campus OS user yet." };
  try {
    const out = await campusTx((tx) => admitStudent(tx, collegeId, actorRow.id, parsed.data));

    if (parsed.data.transport === "college_bus" && parsed.data.busRoute && parsed.data.email) {
      try {
        const [rt] = await campusQueryParams<{
          vehicle_no: string | null;
          driver_name: string | null;
          driver_phone: string | null;
        }>(
          "select vehicle_no, driver_name, driver_phone from transport.routes where college_id=$1 and name=$2 limit 1",
          [collegeId, parsed.data.busRoute]
        );
        const [st] = await campusQueryParams<{ pickup_time: string | null }>(
          `select to_char(s.pickup_time,'HH24:MI') pickup_time
             from transport.stops s join transport.routes r on r.id=s.route_id
            where s.college_id=$1 and r.name=$2 and s.name=$3 limit 1`,
          [collegeId, parsed.data.busRoute, parsed.data.busStop ?? ""]
        );
        const service = createServiceClient();
        const { data: profile } = await service.from("profiles").select("id").ilike("email", parsed.data.email).maybeSingle();
        if (profile) {
          await notify(service, {
            userIds: [profile.id],
            type: "bus_assigned",
            title: `Bus assigned: ${parsed.data.busRoute}${rt?.vehicle_no ? ` (${rt.vehicle_no})` : ""}`,
            body: `Stop: ${parsed.data.busStop ?? "—"}${st?.pickup_time ? ` at ${st.pickup_time}` : ""}. Driver: ${rt?.driver_name ?? "TBA"}${rt?.driver_phone ? ` (${rt.driver_phone})` : ""}.`,
            href: "/services?tab=transport",
            actorId: user.id,
            institutionId: ctx.institutionId,
            dedupeKey: `bus-assign-admit:${out.studentId}`,
          });
        }
      } catch {
        // Non-fatal
      }
    }

    const enquiryId = String(form.get("enquiryId") ?? "");
    if (/^[0-9a-f-]{36}$/i.test(enquiryId)) await campusQueryParams("update adm.enquiries set status='applied' where id=$2 and college_id=$1", [collegeId, enquiryId]);

    revalidatePath("/org/campus", "layout");
    revalidatePath("/services");
    return { done: { ...out, name: `${parsed.data.firstName} ${parsed.data.surname}` } };
  } catch (e) {
    if (e instanceof AdmitError) return { error: e.message };
    return { error: "The student could not be saved. Nothing was recorded; try again." };
  }
}
