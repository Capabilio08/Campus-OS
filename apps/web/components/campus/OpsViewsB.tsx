import Link from "next/link";
import { ArrowRight, CheckCircle2, Plug } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { createServiceClient } from "@/lib/supabase/service";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";
import { OpsActionBtn, OpsFormPanel } from "./OpsFormPanel";
import {
  checkInVisitorAction,
  checkOutVisitorAction,
  issueGatePassAction,
  publishCircularAction,
  saveIntegrationAction,
  schedulePtmAction,
  sendInboxMessageAction,
  updateGatePassStatusAction,
} from "@/app/org/campus/ops-actions";

const Empty = ({ title, body }: { title: string; body: string }) => (
  <div className="cos-card border-dashed px-6 py-12 text-center">
    <p className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{title}</p>
    <p className="mx-auto mt-1 text-[13px] text-[var(--m-muted)]">{body}</p>
  </div>
);

const d = (v: Date | string | null) => {
  if (!v) return "—";
  const dt = new Date(v);
  return Number.isNaN(dt.getTime()) ? String(v) : dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};
const dtShort = (v: Date | string | null) => {
  if (!v) return "—";
  const dt = new Date(v);
  return Number.isNaN(dt.getTime()) ? String(v) : dt.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN")}`;
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

// ===================================================================== 19. Front Desk & Communication
export async function FrontDeskView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  const depts = await campusQueryParams<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", [collegeId]);

  if (view === "passes") {
    const passes = await campusQueryParams<{ id: string; student_id: string | null; person_name: string; kind: string; reason: string; status: string; issued_at: Date }>(
      "select id, student_id, person_name, kind, reason, status, issued_at from campus_ops.gate_passes where college_id=$1 order by issued_at desc limit 60",
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("front-desk")}>
        {canEdit && (
          <OpsFormPanel
            title="Issue gate pass"
            subtitle="Track student, staff, vendor, or visitor exits and returns."
            buttonLabel="Issue pass"
            submitLabel="Create gate pass"
            action={issueGatePassAction}
            fields={[
              { name: "personName", label: "Person name *", required: true },
              { name: "kind", label: "Type", type: "select", defaultValue: "student", options: [{ value: "student", label: "Student" }, { value: "staff", label: "Staff" }, { value: "vendor", label: "Vendor" }, { value: "visitor", label: "Visitor" }] },
              { name: "studentId", label: "Link student (optional)", type: "student", wide: true },
              { name: "reason", label: "Reason *", required: true, placeholder: "Medical appointment / home visit", wide: true },
            ]}
          />
        )}
        {passes.length === 0 ? <Empty title="No gate passes issued" body="Issue a student or visitor gate pass above." /> : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {passes.map((p) => (
              <article key={p.id} className="cos-card flex flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{p.person_name}</h3>
                    <p className="cos-mono text-[11px] text-[var(--m-muted)]">{pretty(p.kind)} · {dtShort(p.issued_at)}</p>
                  </div>
                  <Pill tone={p.status === "returned" ? "ok" : p.status === "exited" ? "warn" : "info"}>{pretty(p.status)}</Pill>
                </div>
                <p className="text-[13px] text-[var(--m-muted)]">{p.reason}</p>
                {canEdit && (p.status === "issued" || p.status === "exited") && (
                  <div className="mt-auto flex flex-wrap gap-2 border-t border-[var(--m-rule)] pt-3">
                    {p.status === "issued" && <OpsActionBtn label="Mark exited" onAct={updateGatePassStatusAction.bind(null, p.id, "exited")} />}
                    <OpsActionBtn label="Mark returned" tone="primary" onAct={updateGatePassStatusAction.bind(null, p.id, "returned")} />
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === "circulars") {
    const items = await campusQueryParams<{ id: string; title: string; body: string; audience: string; department: string | null; pinned: boolean; published_on: Date }>(
      `select c.id, c.title, c.body, c.audience, d.name department, c.pinned, c.published_on
         from campus_ops.circulars c left join acad.departments d on d.id=c.department_id
        where c.college_id=$1 order by c.pinned desc, c.published_on desc, c.created_at desc`,
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("front-desk")}>
        {canEdit && (
          <OpsFormPanel
            title="Publish circular or notice"
            subtitle="Target everyone, students, faculty, parents, or a specific department."
            buttonLabel="New circular"
            submitLabel="Publish notice"
            action={publishCircularAction}
            fields={[
              { name: "title", label: "Headline *", required: true, placeholder: "Mid-semester exam timetable published" },
              { name: "audience", label: "Audience", type: "select", defaultValue: "all", options: [{ value: "all", label: "All" }, { value: "students", label: "Students" }, { value: "faculty", label: "Faculty" }, { value: "parents", label: "Parents" }, { value: "staff", label: "Staff" }] },
              { name: "departmentId", label: "Department (optional)", type: "select", options: [{ value: "", label: "All departments" }, ...depts.map((x) => ({ value: x.id, label: x.name }))] },
              { name: "pinned", label: "Pin to top of notice board", type: "checkbox" },
              { name: "body", label: "Circular content *", type: "textarea", required: true },
            ]}
          />
        )}
        {items.length === 0 ? <Empty title="Notice board is empty" body="Publish a circular or announcement above." /> : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {items.map((c) => (
              <article key={c.id} className="cos-card flex flex-col gap-2.5 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Pill tone={c.pinned ? "warn" : "info"}>{c.pinned ? "Pinned" : pretty(c.audience)}</Pill>
                    {c.department && <span className="cos-mono text-[11px] text-[var(--m-muted)]">{c.department}</span>}
                  </div>
                  <span className="cos-mono text-[11px] text-[var(--m-muted)]">{d(c.published_on)}</span>
                </div>
                <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">{c.title}</h3>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--m-muted)]">{c.body}</p>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === "ptm") {
    const ptms = await campusQueryParams<{ id: string; student_id: string | null; student_name: string | null; parent_name: string | null; department: string | null; scheduled_on: Date; slot_time: string | null; agenda: string | null; status: string }>(
      `select p.id, p.student_id, s.full_name student_name, p.parent_name, d.name department, p.scheduled_on, p.slot_time, p.agenda, p.status
         from campus_ops.ptm_meetings p left join sis.students s on s.id=p.student_id left join acad.departments d on d.id=p.department_id
        where p.college_id=$1 order by p.scheduled_on desc, p.created_at desc`,
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("front-desk")}>
        {canEdit && (
          <OpsFormPanel
            title="Schedule parent-teacher meeting"
            buttonLabel="Schedule PTM"
            submitLabel="Save meeting"
            action={schedulePtmAction}
            fields={[
              { name: "studentId", label: "Student (optional)", type: "student", wide: true },
              { name: "parentName", label: "Parent / guardian name" },
              { name: "departmentId", label: "Department", type: "select", options: [{ value: "", label: "All departments" }, ...depts.map((x) => ({ value: x.id, label: x.name }))] },
              { name: "scheduledOn", label: "Date", type: "date" },
              { name: "slotTime", label: "Time slot", placeholder: "10:30 AM" },
              { name: "agenda", label: "Agenda / remarks", type: "textarea" },
            ]}
          />
        )}
        {ptms.length === 0 ? <Empty title="No PTMs scheduled" body="Schedule an individual or department parent-teacher meeting above." /> : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {ptms.map((p) => (
              <article key={p.id} className="cos-card flex flex-col gap-2.5 p-5">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{p.student_name ?? p.department ?? "Department PTM"}</p>
                  <Pill tone="info">{pretty(p.status)}</Pill>
                </div>
                {p.parent_name && <p className="text-[12.5px] text-[var(--m-muted)]">Parent: {p.parent_name}</p>}
                <p className="cos-mono text-[11.5px] text-[var(--m-muted)]">{d(p.scheduled_on)}{p.slot_time ? ` · ${p.slot_time}` : ""}</p>
                {p.agenda && <p className="text-[12.5px] text-[var(--m-muted)]">{p.agenda}</p>}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === "inbox") {
    const msgs = await campusQueryParams<{ id: string; sender_name: string; recipient_group: string; subject: string; body: string; status: string; created_at: Date }>(
      "select id, sender_name, recipient_group, subject, body, status, created_at from campus_ops.inbox_messages where college_id=$1 order by created_at desc limit 60",
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("front-desk")}>
        {canEdit && (
          <OpsFormPanel
            title="Send message"
            subtitle="Internal desk inbox for parents, faculty, students, and admin offices."
            buttonLabel="Compose"
            submitLabel="Send message"
            action={sendInboxMessageAction}
            fields={[
              { name: "senderName", label: "From *", required: true, defaultValue: "Principal Office" },
              { name: "recipientGroup", label: "To *", required: true, defaultValue: "All HODs" },
              { name: "subject", label: "Subject *", required: true, wide: true },
              { name: "body", label: "Message *", type: "textarea", required: true },
            ]}
          />
        )}
        {msgs.length === 0 ? <Empty title="Inbox is clear" body="Compose an internal message above." /> : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {msgs.map((m) => (
              <article key={m.id} className="cos-card flex flex-col gap-2 p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{m.subject}</h3>
                  <Pill tone="ok">{pretty(m.status)}</Pill>
                </div>
                <p className="cos-mono text-[11px] text-[var(--m-muted)]">{m.sender_name} → {m.recipient_group} · {dtShort(m.created_at)}</p>
                <p className="text-[13px] text-[var(--m-muted)]">{m.body}</p>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Visitors default tab
  const visitors = await campusQueryParams<{ id: string; visitor_name: string; phone: string | null; purpose: string; meeting_with: string | null; badge_no: string | null; checked_in_at: Date; checked_out_at: Date | null }>(
    "select id, visitor_name, phone, purpose, meeting_with, badge_no, checked_in_at, checked_out_at from campus_ops.visitors where college_id=$1 order by (checked_out_at is null) desc, checked_in_at desc limit 60",
    [collegeId]
  );
  return (
    <div className="flex flex-col gap-5" style={tintStyle("front-desk")}>
      {canEdit && (
        <OpsFormPanel
          title="Check in visitor"
          subtitle="Digital visitor log replacing the front-gate paper register."
          buttonLabel="Check in visitor"
          submitLabel="Log entry"
          action={checkInVisitorAction}
          fields={[
            { name: "visitorName", label: "Visitor name *", required: true },
            { name: "phone", label: "Mobile number" },
            { name: "meetingWith", label: "Meeting with", placeholder: "Dr. HOD CSE / Principal" },
            { name: "badgeNo", label: "Badge no.", placeholder: "V-104" },
            { name: "purpose", label: "Purpose *", required: true, wide: true },
          ]}
        />
      )}
      {visitors.length === 0 ? <Empty title="No visitors logged today" body="Check in a visitor at the front desk above." /> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visitors.map((v) => (
            <article key={v.id} className="cos-card flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{v.visitor_name}</h3>
                  <p className="cos-mono text-[11px] text-[var(--m-muted)]">{v.badge_no ? `Badge ${v.badge_no} · ` : ""}In {dtShort(v.checked_in_at)}</p>
                </div>
                <Pill tone={v.checked_out_at ? "neutral" : "ok"}>{v.checked_out_at ? "Left" : "On campus"}</Pill>
              </div>
              <p className="text-[13px] text-[var(--m-muted)]">{v.purpose}{v.meeting_with ? ` · Meeting ${v.meeting_with}` : ""}</p>
              {canEdit && !v.checked_out_at && (
                <div className="mt-auto border-t border-[var(--m-rule)] pt-3">
                  <OpsActionBtn label="Check out" tone="primary" onAct={checkOutVisitorAction.bind(null, v.id)} />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ===================================================================== 21. Analytics & AI

// ===================================================================== 22. Integrations
const INTEGRATION_CATALOG = [
  { key: "capabilio", category: "portal", name: "Capabilio Portal", note: "Live bridge connecting Campus OS with student Launchpad, Skill Passports, notifications, and placement wall." },
  { key: "razorpay", category: "payments", name: "Payment Gateways (Razorpay / PayU)", note: "Online fee collection and automated receipt reconciliation." },
  { key: "biometric", category: "biometric", name: "Biometric Devices (eSSL / ZKTeco)", note: "Sync daily staff & student attendance logs from campus terminals." },
  { key: "apaar_abc", category: "academic_id", name: "APAAR / ABC IDs (NEP India)", note: "Academic Bank of Credits & APAAR IDs. Current external integration requirements have not yet been verified." },
  { key: "google_workspace", category: "workspace", name: "Google Workspace", note: "SSO login, classroom sync, and institutional email provisioning." },
  { key: "microsoft_365", category: "workspace", name: "Microsoft 365 / Teams", note: "Entra SSO, calendar sync, and virtual classroom links." },
] as const;

export async function IntegrationsView({ collegeId, institutionId, canEdit }: { collegeId: string; institutionId: string; canEdit: boolean }) {
  const saved = await campusQueryParams<{ provider_key: string; status: string; endpoint_or_ref: string | null; notes: string | null }>(
    "select provider_key, status, endpoint_or_ref, notes from campus_ops.integrations where college_id=$1",
    [collegeId]
  );
  const byKey = new Map(saved.map((s) => [s.provider_key, s]));

  // Live Capabilio portal bridge counts
  const service = createServiceClient();
  const [{ count: oppCount }, { count: offerCount }] = await Promise.all([
    service.from("opportunities").select("id", { count: "exact", head: true }).eq("institution_id", institutionId),
    service.from("org_placements").select("id", { count: "exact", head: true }).eq("institution_id", institutionId),
  ]);

  return (
    <div className="flex flex-col gap-5" style={tintStyle("integrations")}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {INTEGRATION_CATALOG.map((item) => {
          const isCapabilio = item.key === "capabilio";
          const rec = byKey.get(item.key);
          const status = isCapabilio ? "connected" : (rec?.status ?? (item.key === "apaar_abc" ? "pending_verification" : "not_configured"));
          const tone = status === "connected" ? "ok" : status === "sandbox" ? "info" : status === "pending_verification" ? "warn" : "neutral";
          return (
            <article key={item.key} className="cos-card flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="cos-chip h-10 w-10 shrink-0 rounded-[11px]">
                  {isCapabilio ? <CheckCircle2 size={18} /> : <Plug size={18} />}
                </span>
                <Pill tone={tone}>{pretty(status)}</Pill>
              </div>
              <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{item.name}</h3>
              <p className="text-[12.5px] leading-relaxed text-[var(--m-muted)]">{rec?.notes ?? item.note}</p>
              {isCapabilio && (
                <p className="cos-mono rounded-lg bg-[#eef1fb] px-3 py-2 text-[11.5px] font-semibold text-[#0c1020]">
                  Live sync: {oppCount ?? 0} drives · {offerCount ?? 0} confirmed offers
                </p>
              )}
              {!isCapabilio && rec?.endpoint_or_ref && (
                <p className="cos-mono text-[11.5px] text-[var(--m-ink)]">Ref: {rec.endpoint_or_ref}</p>
              )}
              {canEdit && !isCapabilio && (
                <div className="mt-auto border-t border-[var(--m-rule)] pt-3">
                  <OpsFormPanel
                    title="Configure"
                    buttonLabel="Configure"
                    submitLabel="Save settings"
                    action={saveIntegrationAction}
                    fields={[
                      { name: "providerKey", label: "", type: "hidden", defaultValue: item.key },
                      { name: "category", label: "", type: "hidden", defaultValue: item.category },
                      { name: "name", label: "", type: "hidden", defaultValue: item.name },
                      { name: "status", label: "Status", type: "select", defaultValue: status, options: [{ value: "not_configured", label: "Not configured" }, { value: "pending_verification", label: "Pending verification" }, { value: "sandbox", label: "Sandbox" }, { value: "connected", label: "Connected" }] },
                      { name: "endpointOrRef", label: "Merchant / Tenant / Endpoint ref", defaultValue: rec?.endpoint_or_ref ?? "", hint: "Store reference IDs only, never raw API secrets." },
                      { name: "notes", label: "Notes", type: "textarea", defaultValue: rec?.notes ?? item.note },
                    ]}
                  />
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
