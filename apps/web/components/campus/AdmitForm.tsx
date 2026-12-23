"use client";

import { useActionState, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { admitAction, type AdmitState } from "@/app/org/campus/admissions/new/actions";

export interface AdmitOptions {
  programs: { id: string; name: string; stream: string | null }[];
  years: { id: string; label: string }[];
  sections: { id: string; program_id: string; academic_year_id: string; semester: number; name: string }[];
  stops: { route: string; vehicle_no?: string | null; driver_name?: string | null; driver_phone?: string | null; stop: string; pickup_time?: string | null }[];
  blocks: { name: string; kind: string }[];
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-lp-body text-[13px] font-bold text-app-charcoal">{label}</span>
      {children}
      {hint && !error && <span className="font-lp-body text-[12px] text-app-muted">{hint}</span>}
      {error && <span role="alert" className="font-lp-body text-[12px] font-bold text-[#b4141f]">{error}</span>}
    </label>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="o-card grid gap-4 p-5 sm:grid-cols-2">
    <legend className="sr-only">{title}</legend>
    <h2 className="font-lp-body text-[15px] font-extrabold text-app-charcoal sm:col-span-2">{title}</h2>
    {children}
  </fieldset>
);

export function AdmitForm({ options, lead }: { options: AdmitOptions; lead?: { id: string; name: string; mobile: string; program_id: string | null } }) {
  const [first = "", ...rest] = (lead?.name ?? "").split(" ");
  const [state, action, pending] = useActionState<AdmitState, FormData>(admitAction, {});
  const [programId, setProgramId] = useState(lead?.program_id ?? "");
  const [yearId, setYearId] = useState(options.years[0]?.id ?? "");
  const [residence, setResidence] = useState("day_scholar");
  const [transport, setTransport] = useState("none");
  const [route, setRoute] = useState("");
  const e = state.fieldErrors ?? {};
  const program = options.programs.find((p) => p.id === programId);
  const sections = useMemo(() => options.sections.filter((s) => s.program_id === programId && s.academic_year_id === yearId), [options.sections, programId, yearId]);
  const routes = useMemo(() => {
    const map = new Map<string, { route: string; vehicle_no?: string | null; driver_name?: string | null; driver_phone?: string | null }>();
    for (const s of options.stops) {
      if (!map.has(s.route)) map.set(s.route, { route: s.route, vehicle_no: s.vehicle_no, driver_name: s.driver_name, driver_phone: s.driver_phone });
    }
    return [...map.values()];
  }, [options.stops]);
  const selectedRoute = useMemo(() => routes.find((r) => r.route === route) ?? null, [routes, route]);

  if (state.done) {
    return (
      <div className="o-card flex flex-col gap-4 p-6" role="status">
        <h2 className="o-serif text-[26px] leading-tight text-app-charcoal">{state.done.name} is admitted.</h2>
        <p className="font-lp-body text-[14px] text-app-muted">Admission number {state.done.admissionNo}, application {state.done.applicationNo}.</p>
        <div className="flex flex-wrap gap-2">
          <a href="/org/campus/admissions/new" className="rounded-full bg-[var(--m-ink)] px-5 py-2 font-lp-body text-[13.5px] font-bold text-[#fff]">Admit another student</a>
          <Link href={`/org/campus/students/${state.done.studentId}`} className="rounded-full border border-[var(--m-rule)] px-5 py-2 font-lp-body text-[13.5px] font-bold text-app-charcoal">Open student profile</Link>
          <Link href="/org/campus/students" className="rounded-full border border-[var(--m-rule)] px-5 py-2 font-lp-body text-[13.5px] font-bold text-app-charcoal">View student records</Link>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {lead && <input type="hidden" name="enquiryId" value={lead.id} />}
      <Section title="Student">
        <Field label="First name" error={e.firstName}><input name="firstName" defaultValue={first} className="o-input" autoComplete="off" required /></Field>
        <Field label="Surname" error={e.surname}><input name="surname" defaultValue={rest.join(" ")} className="o-input" autoComplete="off" required /></Field>
        <Field label="Mobile number" error={e.mobile} hint="10 digits. Used for the student's login and alerts."><input name="mobile" defaultValue={lead?.mobile} inputMode="tel" className="o-input" required /></Field>
        <Field label="Email address" error={e.email}><input name="email" type="email" className="o-input" /></Field>
        <Field label="Date of birth" error={e.dob}><input name="dob" type="date" className="o-input" /></Field>
        <Field label="Gender" error={e.gender}>
          <select name="gender" className="o-input" defaultValue="" required><option value="" disabled>Choose</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select>
        </Field>
      </Section>

      <Section title="Parents">
        <Field label="Father's name" error={e.fatherName}><input name="fatherName" className="o-input" required /></Field>
        <Field label="Mother's name" error={e.motherName}><input name="motherName" className="o-input" required /></Field>
        <Field label="Parent's mobile number" error={e.parentMobile}><input name="parentMobile" inputMode="tel" className="o-input" /></Field>
      </Section>

      <Section title="Course">
        <Field label="Academic year" error={e.academicYearId}>
          <select name="academicYearId" className="o-input" value={yearId} onChange={(ev) => setYearId(ev.target.value)} required>{options.years.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}</select>
        </Field>
        <Field label="Branch" error={e.programId} hint={program?.stream ? `Stream: ${program.stream}` : undefined}>
          <select name="programId" className="o-input" value={programId} onChange={(ev) => setProgramId(ev.target.value)} required><option value="" disabled>Choose a branch</option>{options.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </Field>
        <Field label="Class and section" error={e.sectionId} hint={programId && sections.length === 0 ? "No class exists for this branch and year yet." : undefined}>
          <select name="sectionId" className="o-input" defaultValue="" disabled={sections.length === 0}><option value="">Not assigned yet</option>{sections.map((s) => <option key={s.id} value={s.id}>Semester {s.semester}, section {s.name}</option>)}</select>
        </Field>
        <Field label="Roll number (optional)" error={e.rollNo} hint="Leave blank if the college has not issued one yet."><input name="rollNo" className="o-input" autoComplete="off" /></Field>
      </Section>

      <Section title="Hostel and transport">
        <Field label="Where will the student stay?">
          <select name="residence" className="o-input" value={residence} onChange={(ev) => setResidence(ev.target.value)}><option value="day_scholar">At home (day scholar)</option><option value="hostel">In the hostel</option></select>
        </Field>
        <div />
        {residence === "hostel" && (<>
          <Field label="Preferred hostel block" hint="Leave room blank to refer to Hostel Admin for allotment."><select name="hostelBlock" className="o-input" defaultValue=""><option value="">Any suitable block</option>{options.blocks.map((b) => <option key={b.name} value={b.name}>{b.name} ({b.kind})</option>)}</select></Field>
          <Field label="Room number (optional)" hint="If blank, Hostel Admin receives a request to allot a room."><input name="roomNo" className="o-input" placeholder="e.g. 204 or leave blank" /></Field>
        </>)}
        <Field label="How will the student travel?">
          <select name="transport" className="o-input" value={transport} onChange={(ev) => setTransport(ev.target.value)}><option value="none">Walks or lives nearby</option><option value="college_bus">College bus</option><option value="own_vehicle">Own vehicle</option></select>
        </Field>
        <div />
        {transport === "college_bus" && (<>
          <Field label="Bus route & number" hint="Student will be automatically assigned to this route and bus pass updated in their portal.">
            <select name="busRoute" className="o-input" value={route} onChange={(ev) => setRoute(ev.target.value)} required>
              <option value="" disabled>Choose a route</option>
              {routes.map((r) => (
                <option key={r.route} value={r.route}>
                  {r.route}{r.vehicle_no ? ` (${r.vehicle_no})` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Stop">
            <select name="busStop" className="o-input" defaultValue="" required key={route}>
              <option value="" disabled>Choose a stop</option>
              {options.stops.filter((s) => s.route === route).map((s) => (
                <option key={s.stop} value={s.stop}>
                  {s.stop}{s.pickup_time ? ` (${s.pickup_time})` : ""}
                </option>
              ))}
            </select>
          </Field>
          {selectedRoute && (
            <div className="rounded-xl border border-[#cfd6f7] bg-[#eef1fb] px-4 py-3 text-[12.5px] text-[#0c1020] sm:col-span-2">
              <p className="font-semibold">
                Bus {selectedRoute.vehicle_no ?? "number not set"} · {selectedRoute.route}
              </p>
              <p className="mt-0.5">
                Driver: {selectedRoute.driver_name ?? "TBA"}
                {selectedRoute.driver_phone ? ` (${selectedRoute.driver_phone})` : ""} — details will appear in the student&apos;s Transport tab automatically.
              </p>
            </div>
          )}
        </>)}
      </Section>

      {state.error && <p role="alert" className="rounded-xl border border-[#e8b4b8] bg-[#fde8ea] px-4 py-3 font-lp-body text-[13.5px] font-bold text-[#b4141f]">{state.error}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className="rounded-full bg-[var(--m-accent)] px-7 py-3 font-lp-body text-[14px] font-extrabold text-[#fff] shadow-[0_8px_20px_-8px_rgba(255,87,1,0.6)] transition-transform active:scale-[0.98] disabled:opacity-60">{pending ? "Saving…" : "Admit student"}</button>
      </div>
    </form>
  );
}
