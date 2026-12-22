import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bus, Phone, ShieldCheck, Users, Wrench } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { EmptyState, Pill } from "@/components/org/ui";
import { StatCard, Surface, tintStyle } from "@/components/campus/Cards";
import { ProfileTabs, Bar } from "@/components/campus/ProfileKit";
import { StopManager, AddStopForm, AssignRiderForm, MaintenanceForm, PaperForm, RemoveRiderButton, RemoveStopButton, VehicleForm } from "@/components/campus/TransportForms";

export const metadata: Metadata = { title: "Bus route — Campus OS" };

const TABS = [{ key: "overview", label: "Stops and riders" }, { key: "stops", label: "Manage stops" }, { key: "riders", label: "Add riders" }, { key: "vehicle", label: "Vehicle and papers" }, { key: "maintenance", label: "Fuel and maintenance" }];
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : undefined);
const dmy = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "Not recorded");
function validity(d: Date | null): { label: string; tone: "ok" | "warn" | "bad" | "neutral" } {
  if (!d) return { label: "Not recorded", tone: "neutral" };
  const days = Math.ceil((d.getTime() - Date.now()) / 86_400_000);
  return days < 0 ? { label: `Expired ${-days} days ago`, tone: "bad" } : days <= 30 ? { label: `${days} days left`, tone: "warn" } : { label: `Valid until ${dmy(d)}`, tone: "ok" };
}

interface Rider { kind: "student" | "staff"; id: string; name: string; sub: string; stop: string | null; stop_id: string | null }

export default async function RoutePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const canEdit = ctx.kind === "admin";
  const tab = (await searchParams).tab;
  const active = TABS.some((t) => t.key === tab) ? tab! : "overview";
  const P = [collegeId, id];

  const [route] = await campusQueryParams<{ name: string; vehicle_no: string | null; make_model: string | null; fuel_type: string | null; capacity: number; odometer_km: number | null; driver_name: string | null; driver_phone: string | null; driver_staff_id: string | null; insurance_expiry: Date | null; insurance_ref: string | null; fitness_expiry: Date | null; fitness_ref: string | null; last_service_on: Date | null; next_service_due: Date | null }>(
    "select name, vehicle_no, make_model, fuel_type, capacity, odometer_km, driver_name, driver_phone, driver_staff_id, insurance_expiry, insurance_ref, fitness_expiry, fitness_ref, last_service_on, next_service_due from transport.routes where college_id=$1 and id=$2", P);
  if (!route) notFound();

  const [stops, students, staff] = await Promise.all([
    campusQueryParams<{ id: string; name: string; seq: number; pickup_time: string | null }>("select id, name, seq, to_char(pickup_time,'HH24:MI') pickup_time from transport.stops where college_id=$1 and route_id=$2 order by seq", P),
    campusQueryParams<{ id: string; full_name: string; program: string; roll_no: string | null; stop_id: string | null; bus_stop: string | null }>(
      `select s.id, s.full_name, p.name program, s.roll_no, st.id stop_id, v.bus_stop from campus.student_services v join sis.students s on s.id=v.student_id join acad.programs p on p.id=s.program_id
        left join transport.stops st on st.route_id=$2 and st.name=v.bus_stop where v.college_id=$1 and v.transport='college_bus' and v.bus_route=$3 order by s.full_name`, [collegeId, id, route.name]),
    campusQueryParams<{ id: string; full_name: string; designation: string | null; stop_id: string | null; stop: string | null }>(
      `select h.id, u.full_name, h.designation, r.stop_id, st.name stop from transport.staff_riders r join hr.staff h on h.id=r.staff_id join platform.users u on u.id=h.user_id left join transport.stops st on st.id=r.stop_id where r.college_id=$1 and r.route_id=$2 order by u.full_name`, P),
  ]);
  const riders: Rider[] = [
    ...students.map((s) => ({ kind: "student" as const, id: s.id, name: s.full_name, sub: `${s.roll_no ?? ""} ${s.program}`.trim(), stop: s.bus_stop, stop_id: s.stop_id })),
    ...staff.map((s) => ({ kind: "staff" as const, id: s.id, name: s.full_name, sub: s.designation ?? "Staff", stop: s.stop, stop_id: s.stop_id })),
  ];
  const ins = validity(route.insurance_expiry), fit = validity(route.fitness_expiry);
  const base = `/org/campus/transport/routes/${id}`;
  const personHref = (r: Rider) => (r.kind === "student" ? `/org/campus/students/${r.id}` : `/org/campus/faculty/${r.id}`);

  const body = await (async () => {
    if (active === "overview") {
      const unassigned = riders.filter((r) => !r.stop_id);
      return (
        <div className="flex flex-col gap-5">
          {stops.length === 0 ? <EmptyState title="No stops yet" body="Open Manage stops above to add the first stop and build the route." /> : (
            <ol className="grid gap-4 xl:grid-cols-2">
              {stops.map((s, i) => {
                const here = riders.filter((r) => r.stop_id === s.id);
                return (
                  <li key={s.id} className="cos-card p-5 pt-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3"><span className="cos-chip h-9 w-9 text-[14px] font-extrabold">{i + 1}</span><div><p className="font-lp-body text-[15px] font-extrabold text-app-charcoal">{s.name}</p><p className="font-lp-body text-[12.5px] text-app-muted">{s.pickup_time ? `Pickup ${s.pickup_time}` : "Pickup time not set"}, {here.length} {here.length === 1 ? "rider" : "riders"}</p></div></div>
                      {canEdit && here.length === 0 && <RemoveStopButton label={`Remove ${s.name}`} routeId={id} stopId={s.id} />}
                    </div>
                    {here.length > 0 && (
                      <ul className="mt-4 flex flex-col gap-1.5">
                        {here.map((r) => (
                          <li key={r.kind + r.id} className="flex items-center justify-between gap-2 rounded-xl bg-[#fffdf8]/80 px-3 py-2">
                            <Link href={personHref(r)} className="min-w-0 font-lp-body text-[13.5px]"><span className="font-bold text-app-charcoal">{r.name}</span> <span className="text-app-muted">{r.kind === "staff" ? "Staff, " : ""}{r.sub}</span></Link>
                            {canEdit && <RemoveRiderButton label={`Remove ${r.name} from the bus`} routeId={id} kind={r.kind} personId={r.id} />}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {unassigned.length > 0 && <Surface tint="transport" title={`${unassigned.length} riders whose stop is not on this route`}><ul className="flex flex-wrap gap-2">{unassigned.map((r) => <li key={r.kind + r.id}><Link href={personHref(r)} className="rounded-full border border-[var(--m-rule)] px-3 py-1 font-lp-body text-[12.5px] font-bold text-app-muted">{r.name}{r.stop ? `, ${r.stop}` : ""}</Link></li>)}</ul></Surface>}
          {canEdit && <Surface tint="transport" title="Add a stop"><AddStopForm routeId={id} /></Surface>}
        </div>
      );
    }
    if (active === "stops") {
      return canEdit ? <StopManager routeId={id} stops={stops.map((s) => ({ id: s.id, name: s.name, time: s.pickup_time, riders: riders.filter((r) => r.stop_id === s.id).length }))} /> : <EmptyState title="Stops can be changed by the principal" body="Ask the principal or vice principal to add or reorder stops." />;
    }
    if (active === "riders") {
      return (
        <div className="flex flex-col gap-5">
          {canEdit && <Surface tint="transport" title="Add a rider"><AssignRiderForm routeId={id} stops={stops.map((s) => ({ id: s.id, name: s.name }))} /></Surface>}
          {riders.length === 0 ? (
            <EmptyState title="No riders assigned yet" body="Assign students or staff above, or choose this route during Admissions." />
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
              {riders.map((r) => (
                <article key={r.kind + r.id} className="cos-card flex h-full flex-col gap-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={personHref(r)} className="block truncate font-lp-display text-[15px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]">
                        {r.name}
                      </Link>
                      <p className="truncate text-[12px] text-[var(--m-muted)]">{r.sub || "—"}</p>
                    </div>
                    <Pill tone={r.kind === "staff" ? "info" : "neutral"}>{r.kind === "staff" ? "Staff" : "Student"}</Pill>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--m-rule)] pt-2.5">
                    <span className="cos-mono truncate text-[11.5px] font-medium text-[var(--t-fg)]">
                      Stop: {r.stop ?? "Not set"}
                    </span>
                    {canEdit && <RemoveRiderButton label={`Remove ${r.name} from the bus`} routeId={id} kind={r.kind} personId={r.id} />}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      );
    }
    if (active === "vehicle") {
      const papers = await campusQueryParams<{ name: string; expires_on: Date; reference: string | null }>(
        "select name, expires_on, reference from transport.route_papers where college_id=$1 and route_id=$2 order by expires_on",
        P
      );
      return (
        <div className="flex flex-col gap-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Surface tint="transport" title="Insurance"><Pill tone={ins.tone}>{ins.label}</Pill><p className="mt-2 font-lp-body text-[13px] text-app-muted">Policy {route.insurance_ref ?? "not recorded"}</p></Surface>
            <Surface tint="transport" title="Fitness certificate"><Pill tone={fit.tone}>{fit.label}</Pill><p className="mt-2 font-lp-body text-[13px] text-app-muted">Certificate {route.fitness_ref ?? "not recorded"}</p></Surface>
          </div>
          {papers.length > 0 && <Surface tint="transport" title="Other documents"><ul className="flex flex-col gap-2">{papers.map((p) => { const v = validity(p.expires_on); return <li key={p.name} className="flex items-center justify-between gap-3 font-lp-body text-[14px]"><span className="font-bold text-app-charcoal">{p.name}<span className="font-normal text-app-muted">{p.reference ? `, ${p.reference}` : ""}</span></span><Pill tone={v.tone}>{v.label}</Pill></li>; })}</ul></Surface>}
          {canEdit && (<>
            <Surface tint="transport" title="Vehicle, driver and certificates"><VehicleForm routeId={id} d={{ vehicleNo: route.vehicle_no ?? "", makeModel: route.make_model ?? "", fuelType: route.fuel_type ?? "", capacity: route.capacity, odometerKm: route.odometer_km, driverStaffId: route.driver_staff_id, driverName: route.driver_name, driverPhone: route.driver_phone, insuranceExpiry: iso(route.insurance_expiry), insuranceRef: route.insurance_ref ?? "", fitnessExpiry: iso(route.fitness_expiry), fitnessRef: route.fitness_ref ?? "" }} /></Surface>
            <Surface tint="transport" title="Add or renew another document"><PaperForm routeId={id} /></Surface>
          </>)}
        </div>
      );
    }
    const log = await campusQueryParams<{
      on_date: Date | null;
      kind: string;
      cost: string | null;
      odometer_km: number | null;
      litres: string | null;
      note: string | null;
    }>("select on_date, kind, cost, odometer_km, litres, note from transport.maintenance_log where college_id=$1 and route_id=$2 order by on_date desc", P);
    const spend = log.reduce((s, r) => s + Number(r.cost ?? 0), 0);
    return (
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatCard tint="transport" icon={Wrench} label="Last service" value={<span className="text-[26px]">{dmy(route.last_service_on)}</span>} />
          <StatCard tint="transport" icon={Wrench} label="Next service due" value={<span className="text-[26px]">{dmy(route.next_service_due)}</span>} />
          <StatCard tint="transport" icon={Bus} label="Odometer" value={route.odometer_km ? `${route.odometer_km.toLocaleString("en-IN")} km` : "—"} />
          <StatCard tint="transport" label="Spent so far" value={`₹${spend.toLocaleString("en-IN")}`} />
        </div>
        {canEdit && <Surface tint="transport" title="Add to the log"><MaintenanceForm routeId={id} /></Surface>}
        {log.length ? (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {log.map((entry, idx) => (
              <article key={`${entry.kind}-${idx}`} className="cos-card flex flex-col gap-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="cos-mono rounded bg-[var(--m-ground)] px-2 py-0.5 text-[10.5px] font-semibold uppercase text-[var(--t-fg)]">
                    {entry.kind}
                  </span>
                  <span className="cos-mono text-[11.5px] text-[var(--m-muted)]">{dmy(entry.on_date)}</span>
                </div>
                <p className="cos-num text-[22px] leading-none text-[var(--m-ink)]">
                  {entry.cost ? `₹${Number(entry.cost).toLocaleString("en-IN")}` : "—"}
                </p>
                <p className="cos-mono text-[11.5px] text-[var(--m-muted)]">
                  {[
                    entry.odometer_km ? `${entry.odometer_km.toLocaleString("en-IN")} km` : null,
                    entry.litres ? `${Number(entry.litres)} L` : null,
                  ].filter(Boolean).join(" · ") || "No meter reading"}
                </p>
                {entry.note && <p className="text-[12.5px] text-[var(--m-ink)]">{entry.note}</p>}
              </article>
            ))}
          </div>
        ) : <EmptyState title="Nothing logged yet" body="Fuel fills, services and repairs for this bus appear here." />}
      </div>
    );
  })();

  const fill = riders.length;
  return (
    <div className="flex flex-col gap-6" style={tintStyle("transport")}>
      <header className="cos-card p-6 pt-8">
        <Link href="/org/campus/transport" className="font-lp-body text-[12.5px] font-bold text-app-muted hover:text-app-charcoal">← All routes</Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-center gap-4">
            <span className="cos-chip h-16 w-16"><Bus size={30} strokeWidth={2} /></span>
            <div>
              <h1 className="o-serif text-[32px] leading-tight text-app-charcoal">{route.name}</h1>
              <p className="font-lp-body text-[14px] text-app-muted">{[route.vehicle_no, route.make_model, route.fuel_type].filter(Boolean).join("  |  ") || "Vehicle details not recorded"}</p>
              <div className="mt-3 flex flex-wrap gap-2"><Pill tone={ins.tone}><ShieldCheck size={11} className="mr-1 inline" aria-hidden="true" />Insurance: {ins.label}</Pill><Pill tone={fit.tone}>Fitness: {fit.label}</Pill></div>
            </div>
          </div>
          <div className="grid min-w-[260px] gap-3">
            <div className="rounded-2xl bg-[#fffdf8]/80 p-4"><p className="font-lp-body text-[12px] font-bold text-app-muted">Driver</p><p className="font-lp-body text-[16px] font-extrabold text-app-charcoal">{route.driver_name ?? "Not assigned"}</p>{route.driver_phone && <a href={`tel:${route.driver_phone}`} className="mt-0.5 inline-flex items-center gap-1.5 font-lp-body text-[13.5px] font-bold text-[var(--t-fg)]"><Phone size={13} aria-hidden="true" />{route.driver_phone}</a>}</div>
            <div className="rounded-2xl bg-[#fffdf8]/80 p-4"><div className="flex items-center gap-1.5 font-lp-body text-[12px] font-bold text-app-muted"><Users size={13} aria-hidden="true" />Seats filled</div><Bar label={`${fill} of ${route.capacity}`} value={fill} max={route.capacity} />{fill > route.capacity && <p className="mt-2"><Pill tone="bad">Over capacity by {fill - route.capacity}</Pill></p>}</div>
          </div>
        </div>
      </header>
      {canEdit && active !== "stops" && <div className="flex flex-wrap gap-2"><Link href={`${base}?tab=stops`} className="o-btn">+ Add or reorder stops</Link><Link href={`${base}?tab=riders`} className="o-btn o-btn-ghost">+ Add a rider</Link></div>}
      <ProfileTabs base={base} tabs={TABS} active={active} />
      {body}
    </div>
  );
}
