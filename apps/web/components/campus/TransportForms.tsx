"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { CheckCircle2, Phone, Search, Trash2, X } from "lucide-react";
import { Field, FormMessage, PersonPicker, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import type { DriverSearchHit } from "@/app/api/campus/transport/drivers/route";
import { addMaintenanceAction, addStopAction, moveStopAction, updateStopAction, assignRiderAction, createRouteAction, removeRiderAction, removeStopAction, savePaperAction, updateVehicleAction } from "@/app/org/campus/transport/actions";

export interface VehicleDefaults { name?: string; vehicleNo?: string; makeModel?: string; fuelType?: string; capacity?: number; odometerKm?: number | null; driverStaffId?: string | null; driverName?: string | null; driverPhone?: string | null; insuranceExpiry?: string; insuranceRef?: string; fitnessExpiry?: string; fitnessRef?: string }

function DriverSearchField({
  initialStaffId,
  initialName,
  initialPhone,
}: {
  initialStaffId?: string | null;
  initialName?: string | null;
  initialPhone?: string | null;
}) {
  const [staffId, setStaffId] = useState(initialStaffId ?? "");
  const [driverName, setDriverName] = useState(initialName ?? "");
  const [driverPhone, setDriverPhone] = useState(initialPhone ?? "");
  const [results, setResults] = useState<DriverSearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(Boolean(initialName || initialStaffId));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleNameChange = (val: string) => {
    setDriverName(val);
    setSelected(false);
    setStaffId("");
    if (timer.current) clearTimeout(timer.current);
    const trimmed = val.trim();
    if (!trimmed) {
      setResults([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    setOpen(true);
    setLoading(true);
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/campus/transport/drivers?q=${encodeURIComponent(trimmed)}`);
        const json = (await res.json()) as { results?: DriverSearchHit[] };
        setResults(json.results ?? []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);
  };

  const pickDriver = (hit: DriverSearchHit) => {
    setStaffId(hit.staffId ?? "");
    setDriverName(hit.name);
    setDriverPhone(hit.phone ?? "");
    setSelected(true);
    setOpen(false);
    setResults([]);
  };

  const clearSelection = () => {
    setStaffId("");
    setDriverName("");
    setDriverPhone("");
    setSelected(false);
    setResults([]);
    setOpen(false);
  };

  return (
    <>
      <input type="hidden" name="driverStaffId" value={staffId} />
      <div className="relative flex flex-col gap-1.5">
        <span className="font-lp-body text-[13px] font-bold text-app-charcoal">Driver name</span>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--m-muted)]" aria-hidden="true" />
          <input
            name="driverName"
            value={driverName}
            onChange={(e) => handleNameChange(e.target.value)}
            onFocus={() => {
              if (!selected && driverName.trim().length > 0) setOpen(true);
            }}
            onBlur={() => setTimeout(() => setOpen(false), 180)}
            placeholder="Search driver name…"
            autoComplete="off"
            className="o-input !pl-9 !pr-9"
          />
          {driverName && (
            <button
              type="button"
              onClick={clearSelection}
              aria-label="Clear driver"
              className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-[var(--m-muted)] hover:bg-[var(--m-ground)] hover:text-[var(--m-ink)]"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <span className="font-lp-body text-[12px] text-app-muted">
          {selected ? (
            <span className="inline-flex items-center gap-1 font-medium text-[#0c1020]">
              <CheckCircle2 size={12.5} aria-hidden="true" />
              Driver selected{driverPhone ? " — mobile auto-filled" : ""}
            </span>
          ) : (
            "Matches registered drivers only (non-driver staff won't appear)."
          )}
        </span>

        {open && !selected && (
          <div className="absolute left-0 right-0 top-[68px] z-30 max-h-60 overflow-y-auto rounded-xl border border-[var(--m-rule)] bg-[#fff] p-1.5 shadow-[0_14px_30px_-10px_rgba(13,27,30,0.22)]">
            {loading ? (
              <p className="px-3 py-2.5 text-[12.5px] text-[var(--m-muted)]">Searching drivers…</p>
            ) : results.length === 0 ? (
              <p className="px-3 py-2.5 text-[12.5px] text-[var(--m-muted)]">
                No registered driver matches &ldquo;{driverName.trim()}&rdquo;. Keep typing to add them as a new driver.
              </p>
            ) : (
              results.map((hit) => (
                <button
                  key={`${hit.source}-${hit.staffId ?? hit.name}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickDriver(hit);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[#eef1fb]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[var(--m-ink)]">{hit.name}</p>
                    <p className="truncate text-[11.5px] text-[var(--m-muted)]">
                      {hit.source === "staff" ? "Staff driver" : "Route driver"} · {hit.detail}
                    </p>
                  </div>
                  {hit.phone && (
                    <span className="cos-mono inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--m-ground)] px-2 py-0.5 text-[11px] font-semibold text-[#4361ee]">
                      <Phone size={11} aria-hidden="true" />
                      {hit.phone}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <Field label="Driver mobile number" hint={selected && driverPhone ? "Auto-filled from selected driver." : "10-digit mobile number"}>
        <input
          name="driverPhone"
          value={driverPhone}
          onChange={(e) => setDriverPhone(e.target.value)}
          inputMode="tel"
          placeholder="9876543210"
          className="o-input"
        />
      </Field>
    </>
  );
}

function VehicleFields({ d, withName }: { d: VehicleDefaults; withName: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {withName && <Field label="Route name" hint="For example: Route 7, Gachibowli"><input name="name" className="o-input" required /></Field>}
      <Field label="Vehicle registration number"><input name="vehicleNo" defaultValue={d.vehicleNo} className="o-input" placeholder="AP 31 TX 4107" required /></Field>
      <Field label="Make and model"><input name="makeModel" defaultValue={d.makeModel} className="o-input" placeholder="Ashok Leyland Lynx" /></Field>
      <Field label="Fuel"><select name="fuelType" defaultValue={d.fuelType ?? ""} className="o-input"><option value="">Not recorded</option><option value="diesel">Diesel</option><option value="petrol">Petrol</option><option value="cng">CNG</option><option value="electric">Electric</option></select></Field>
      <Field label="Seats"><input name="capacity" type="number" min={1} defaultValue={d.capacity} className="o-input" required /></Field>
      <Field label="Odometer (km)"><input name="odometerKm" type="number" min={0} defaultValue={d.odometerKm ?? ""} className="o-input" /></Field>
      <DriverSearchField initialStaffId={d.driverStaffId} initialName={d.driverName} initialPhone={d.driverPhone} />
      <Field label="Insurance valid until"><input name="insuranceExpiry" type="date" defaultValue={d.insuranceExpiry} className="o-input" /></Field>
      <Field label="Insurance policy number"><input name="insuranceRef" defaultValue={d.insuranceRef} className="o-input" /></Field>
      <Field label="Fitness certificate valid until"><input name="fitnessExpiry" type="date" defaultValue={d.fitnessExpiry} className="o-input" /></Field>
      <Field label="Fitness certificate number"><input name="fitnessRef" defaultValue={d.fitnessRef} className="o-input" /></Field>
    </div>
  );
}

export function NewRouteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createRouteAction, {});
  return (
    <form action={action} className="flex flex-col gap-5">
      <VehicleFields d={{}} withName />
      <FormMessage state={state} />
      <div><SubmitButton pending={pending}>Add bus and route</SubmitButton></div>
    </form>
  );
}

export function VehicleForm({ routeId, d }: { routeId: string; d: VehicleDefaults }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateVehicleAction.bind(null, routeId), {});
  return (
    <form action={action} className="flex flex-col gap-5">
      <VehicleFields d={d} withName={false} />
      <FormMessage state={state} />
      <div><SubmitButton pending={pending}>Save vehicle details</SubmitButton></div>
    </form>
  );
}

export function AddStopForm({ routeId }: { routeId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addStopAction.bind(null, routeId), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <Field label="New stop"><input name="name" className="o-input" required /></Field>
      <Field label="Pickup time"><input name="pickupTime" type="time" className="o-input" /></Field>
      <SubmitButton pending={pending}>Add stop</SubmitButton>
      <div className="basis-full"><FormMessage state={state} /></div>
    </form>
  );
}

export function AssignRiderForm({ routeId, stops }: { routeId: string; stops: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(assignRiderAction.bind(null, routeId), {});
  const [kind, setKind] = useState<"student" | "staff">("student");
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Who is travelling"><select name="kind" value={kind} onChange={(e) => setKind(e.target.value as "student" | "staff")} className="o-input"><option value="student">A student</option><option value="staff">A staff member</option></select></Field>
        <Field label="Boards and drops at"><select name="stopId" className="o-input" defaultValue="" required><option value="" disabled>Choose a stop</option>{stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      </div>
      <PersonPicker key={kind} kind={kind} name="personId" label={kind === "student" ? "Student" : "Staff member"} required />
      <FormMessage state={state} />
      <div><SubmitButton pending={pending}>Add to this bus</SubmitButton></div>
    </form>
  );
}

function TrashButton({ label, onRemove }: { label: string; onRemove: () => Promise<void> }) {
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} aria-label={label} title={label} onClick={() => start(onRemove)} className="rounded-full p-1.5 text-app-muted hover:bg-[#fde8ea] hover:text-[#b4141f] disabled:opacity-50"><Trash2 size={15} aria-hidden="true" /></button>;
}
export function RemoveStopButton({ routeId, stopId, label }: { routeId: string; stopId: string; label: string }) {
  return <TrashButton label={label} onRemove={() => removeStopAction(routeId, stopId)} />;
}
export function RemoveRiderButton({ routeId, kind, personId, label }: { routeId: string; kind: "student" | "staff"; personId: string; label: string }) {
  return <TrashButton label={label} onRemove={() => removeRiderAction(routeId, kind, personId)} />;
}

export function MaintenanceForm({ routeId }: { routeId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addMaintenanceAction.bind(null, routeId), {});
  const [kind, setKind] = useState("fuel");
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-3">
      <Field label="What was done"><select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className="o-input"><option value="fuel">Fuel</option><option value="service">Service</option><option value="repair">Repair</option><option value="tyres">Tyres</option><option value="other">Other</option></select></Field>
      <Field label="Date"><input name="onDate" type="date" className="o-input" required /></Field>
      <Field label="Cost (₹)"><input name="cost" type="number" min={0} step="0.01" className="o-input" /></Field>
      <Field label="Odometer (km)"><input name="odometerKm" type="number" min={0} className="o-input" /></Field>
      {kind === "fuel" && <Field label="Litres"><input name="litres" type="number" min={0} step="0.01" className="o-input" /></Field>}
      {kind === "service" && <Field label="Next service due"><input name="nextServiceDue" type="date" className="o-input" /></Field>}
      <Field label="Note" wide><input name="note" className="o-input" maxLength={500} /></Field>
      <div className="sm:col-span-3"><FormMessage state={state} /></div>
      <div><SubmitButton pending={pending}>Add to log</SubmitButton></div>
    </form>
  );
}

export function PaperForm({ routeId }: { routeId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(savePaperAction.bind(null, routeId), {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-3">
      <Field label="Document" hint="Pollution certificate, permit, RC book…"><input name="name" className="o-input" required /></Field>
      <Field label="Valid until"><input name="expiresOn" type="date" className="o-input" required /></Field>
      <Field label="Reference number"><input name="reference" className="o-input" /></Field>
      <div className="sm:col-span-3"><FormMessage state={state} /></div>
      <div><SubmitButton pending={pending}>Save document</SubmitButton></div>
    </form>
  );
}

interface StopRowData { id: string; name: string; time: string | null; riders: number }

/** Build the route's stops: add one, set its pickup time, rename it, put it in order, or take it off. */
export function StopManager({ routeId, stops }: { routeId: string; stops: StopRowData[] }) {
  return (
    <div className="flex flex-col gap-5">
      <section className="tp-addstop"><h3>Add a stop</h3><p>Stops are added at the end of the route. Use the arrows below to move one earlier or later.</p><AddStopForm routeId={routeId} /></section>
      {stops.length === 0 ? <p className="tp-none">No stops yet. Add the first one above.</p> : <ol className="tp-manage">{stops.map((s, i) => <StopRow key={s.id} routeId={routeId} stop={s} n={i + 1} first={i === 0} last={i === stops.length - 1} />)}</ol>}
    </div>
  );
}

function StopRow({ routeId, stop, n, first, last }: { routeId: string; stop: StopRowData; n: number; first: boolean; last: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateStopAction.bind(null, routeId, stop.id), {});
  const [moving, start] = useTransition();
  return (
    <li className="tp-mrow">
      <span className="tp-n">{n}</span>
      <form action={action} className="tp-edit"><input name="name" defaultValue={stop.name} className="o-input" aria-label={`Name of stop ${n}`} required /><input name="pickupTime" type="time" defaultValue={stop.time ?? ""} className="o-input" aria-label={`Pickup time for ${stop.name}`} /><button type="submit" className="o-btn o-btn-ghost" disabled={pending}>{pending ? "Saving…" : "Save"}</button></form>
      <span className="tp-riders">{stop.riders} rider{stop.riders === 1 ? "" : "s"}</span>
      <span className="tp-mv"><button type="button" disabled={first || moving} onClick={() => start(async () => { await moveStopAction(routeId, stop.id, "up"); })} aria-label={`Move ${stop.name} earlier`}>↑</button><button type="button" disabled={last || moving} onClick={() => start(async () => { await moveStopAction(routeId, stop.id, "down"); })} aria-label={`Move ${stop.name} later`}>↓</button></span>
      {stop.riders === 0 ? <RemoveStopButton label={`Remove ${stop.name}`} routeId={routeId} stopId={stop.id} /> : <span className="tp-keep" title="Move the riders to another stop first">In use</span>}
      {(state.error || state.ok) && <p className={state.error ? "tp-bad" : "tp-ok"}>{state.error ?? state.ok}</p>}
    </li>
  );
}
