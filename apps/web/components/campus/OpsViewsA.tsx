import Link from "next/link";
import "./research.css";
import { campusQueryParams } from "@/lib/campus/db";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";
import { OpsActionBtn, OpsFormPanel } from "./OpsFormPanel";
import {
  addCommitteeMemberAction,
  adjustStoreStockAction,
  createAlumniAction,
  createAlumniEventAction,
  createAssetAction,
  createCampusEventAction,
  createClubAction,
  createCocurricularAction,
  createCommitteeAction,
  createDonationAction,
  createMaintenanceAction,
  createMeetingAction,
  createMentoringAction,
  createPurchaseRequestAction,
  createScholarshipAction,
  createStoreItemAction,
  createSurveyAction,
  resolveMaintenanceAction,
  submitComplaintAction,
  updateCertificateStatusAction,
  updateComplaintStatusAction,
  updateMeetingStatusAction,
  updatePurchaseStatusAction,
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
const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN")}`;
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "•";

// ===================================================================== 16. Committees & Compliance
export async function CommitteesBoards({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  const committees = await campusQueryParams<{ id: string; kind: string; name: string; mandate: string | null; members: string; open_cases: string }>(
    `select c.id, c.kind, c.name, c.mandate,
            (select count(*) from campus_ops.committee_members m where m.committee_id=c.id) members,
            (select count(*) from campus_ops.complaints x where x.committee_id=c.id and x.status in ('open','under_review')) open_cases
       from campus_ops.committees c where c.college_id=$1 order by c.name`,
    [collegeId]
  );

  if (view === "meetings") {
    const meetings = await campusQueryParams<{ id: string; committee_name: string; title: string; met_on: Date; minutes: string | null; action_items: string | null; action_status: string }>(
      `select m.id, c.name committee_name, m.title, m.met_on, m.minutes, m.action_items, m.action_status
         from campus_ops.committee_meetings m join campus_ops.committees c on c.id=m.committee_id
        where m.college_id=$1 order by m.met_on desc, m.created_at desc`,
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("committees")}>
        {canEdit && (
          <OpsFormPanel
            title="Log committee meeting & minutes"
            subtitle="Track agenda, recorded minutes, and follow-up action items."
            buttonLabel="New meeting"
            submitLabel="Save minutes"
            action={createMeetingAction}
            fields={[
              { name: "committeeId", label: "Committee *", type: "select", required: true, options: [{ value: "", label: "Select committee" }, ...committees.map((c) => ({ value: c.id, label: c.name }))] },
              { name: "title", label: "Meeting title *", required: true, placeholder: "Q4 IQAC Compliance Review" },
              { name: "metOn", label: "Date", type: "date" },
              { name: "agenda", label: "Agenda", type: "textarea" },
              { name: "minutes", label: "Minutes", type: "textarea" },
              { name: "actionItems", label: "Action items", type: "textarea" },
            ]}
          />
        )}
        {meetings.length === 0 ? <Empty title="No meetings logged yet" body="Record committee meetings, minutes, and action items above." /> : (
          <div className="rp-lanes">
            {([["open", "To do", "on_hold"], ["in_progress", "In progress", "sanctioned"], ["completed", "Done", "granted"]] as const).map(([k, label, tone]) => {
              const list = meetings.filter((m) => m.action_status === k);
              return (
                <section key={k} className="rp-lane" data-t={tone}><header><b>{label}</b><em>{list.length}</em></header>
                  {list.length === 0 ? <p className="rp-none">None</p> : list.map((m) => (
              <article key={m.id} className="cos-card flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="cos-mono text-[11px] font-semibold text-[var(--t-fg)]">{m.committee_name}</p>
                    <h3 className="mt-1 font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">{m.title}</h3>
                  </div>
                  <Pill tone={m.action_status === "completed" ? "ok" : m.action_status === "in_progress" ? "info" : "warn"}>{pretty(m.action_status)}</Pill>
                </div>
                <p className="cos-mono text-[11.5px] text-[var(--m-muted)]">Held {d(m.met_on)}</p>
                {m.minutes && <p className="text-[13px] text-[var(--m-ink)]">{m.minutes}</p>}
                {m.action_items && <p className="rounded-lg bg-[#faf9f5] p-3 text-[12.5px] text-[var(--m-muted)]"><strong className="text-[var(--m-ink)]">Actions:</strong> {m.action_items}</p>}
                {canEdit && m.action_status !== "completed" && (
                  <div className="mt-auto flex flex-wrap gap-2 border-t border-[var(--m-rule)] pt-3">
                    {m.action_status === "open" && <OpsActionBtn label="Mark in progress" onAct={updateMeetingStatusAction.bind(null, m.id, "in_progress")} />}
                    <OpsActionBtn label="Complete actions" tone="primary" onAct={updateMeetingStatusAction.bind(null, m.id, "completed")} />
                  </div>
                )}
              </article>
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (view === "complaints") {
    const cases = await campusQueryParams<{ id: string; category: string; subject: string; details: string; is_anonymous: boolean; reporter_name: string | null; student_name: string | null; student_id: string | null; case_no: string | null; source: string; committee_name: string | null; status: string; created_at: Date }>(
      `select x.id, x.category, x.subject, x.details, x.is_anonymous, x.reporter_name, s.full_name student_name, x.student_id, c.name committee_name, x.status, x.created_at, x.case_no, x.source
         from campus_ops.complaints x left join sis.students s on s.id=x.student_id left join campus_ops.committees c on c.id=x.committee_id
        where x.college_id=$1 order by x.created_at desc`,
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("committees")}>
        {canEdit && (
          <OpsFormPanel
            title="File compliance complaint or grievance"
            subtitle="Supports anonymous submission. Auto-routes to Anti-ragging, Women's cell, Grievance, Discipline, or IQAC."
            buttonLabel="Submit complaint"
            submitLabel="Submit case"
            action={submitComplaintAction}
            fields={[
              { name: "category", label: "Category *", type: "select", defaultValue: "grievance", options: [{ value: "anti_ragging", label: "Anti-ragging" }, { value: "grievance", label: "Grievance" }, { value: "womens_cell", label: "Women's cell" }, { value: "discipline", label: "Discipline" }, { value: "iqac", label: "IQAC" }, { value: "academic", label: "Academic" }, { value: "facility", label: "Facility" }, { value: "other", label: "Other" }] },
              { name: "subject", label: "Subject *", required: true },
              { name: "isAnonymous", label: "Submit anonymously (hides reporter identity)", type: "checkbox", wide: true },
              { name: "studentId", label: "Student (optional, ignored if anonymous)", type: "student", wide: true },
              { name: "reporterName", label: "Reporter name (optional)" },
              { name: "committeeId", label: "Committee (auto-routed if blank)", type: "select", options: [{ value: "", label: "Auto-route by category" }, ...committees.map((c) => ({ value: c.id, label: c.name }))] },
              { name: "details", label: "Complaint details *", type: "textarea", required: true },
            ]}
          />
        )}
        {cases.length === 0 ? <Empty title="No complaints in queue" body="Filed grievances and anonymous reports appear here." /> : (
          <div className="rp-lanes">
            {([["open", "Open", "on_hold"], ["under_review", "Under review", "sanctioned"], ["resolved", "Resolved", "granted"], ["dismissed", "Dismissed", "completed"]] as const).map(([k, label, tone]) => {
              const list = cases.filter((x) => (k === "under_review" ? x.status === "under_review" || x.status === "action_taken" : x.status === k));
              return (
                <section key={k} className="rp-lane" data-t={tone}><header><b>{label}</b><em>{list.length}</em></header>
                  {list.length === 0 ? <p className="rp-none">None</p> : list.map((x) => (
              <article key={x.id} className="cos-card flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="cos-mono rounded bg-[var(--m-ground)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--t-fg)]">{pretty(x.category)}</span>{x.case_no && <span className="cos-mono ml-1.5 text-[10.5px] font-semibold text-[var(--m-muted)]">{x.case_no}{x.source !== "office" ? ` · raised by ${x.source === "student" ? "a student" : "staff"}` : ""}</span>}
                    <h3 className="mt-1.5 font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{x.subject}</h3>
                  </div>
                  <Pill tone={x.status === "resolved" ? "ok" : x.status === "open" ? "bad" : "warn"}>{pretty(x.status)}</Pill>
                </div>
                <p className="text-[13px] text-[var(--m-muted)]">{x.details}</p>
                <p className="text-[12px] text-[var(--m-muted)]">
                  By: <strong className="text-[var(--m-ink)]">{x.is_anonymous ? "Anonymous" : (x.student_name ?? x.reporter_name ?? "Staff / Office")}</strong>
                  {x.committee_name ? ` · Routed to ${x.committee_name}` : ""}
                </p>
                {canEdit && x.status !== "resolved" && x.status !== "dismissed" && (
                  <div className="mt-auto flex flex-wrap gap-2 border-t border-[var(--m-rule)] pt-3">
                    {x.status === "open" && <OpsActionBtn label="Start review" onAct={updateComplaintStatusAction.bind(null, x.id, "under_review")} />}
                    <OpsActionBtn label="Mark resolved" tone="primary" onAct={updateComplaintStatusAction.bind(null, x.id, "resolved")} />
                    <OpsActionBtn label="Dismiss" tone="danger" onAct={updateComplaintStatusAction.bind(null, x.id, "dismissed")} />
                  </div>
                )}
              </article>
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5" style={tintStyle("committees")}>
      {canEdit && (
        <div className="grid gap-4 lg:grid-cols-2">
          <OpsFormPanel
            title="Create statutory committee"
            subtitle="Anti-ragging, IQAC, grievance, women's cell, or discipline."
            buttonLabel="New committee"
            submitLabel="Create committee"
            action={createCommitteeAction}
            fields={[
              { name: "kind", label: "Type *", type: "select", defaultValue: "anti_ragging", options: [{ value: "anti_ragging", label: "Anti-ragging" }, { value: "iqac", label: "IQAC" }, { value: "grievance", label: "Grievance" }, { value: "womens_cell", label: "Women's cell" }, { value: "discipline", label: "Discipline" }, { value: "other", label: "Other" }] },
              { name: "name", label: "Committee name *", required: true, placeholder: "Anti-Ragging Committee" },
              { name: "mandate", label: "Mandate & charter", type: "textarea" },
            ]}
          />
          <OpsFormPanel
            title="Add committee member"
            subtitle="Assign faculty, staff, student, or external nominees."
            buttonLabel="Add member"
            submitLabel="Save member"
            action={addCommitteeMemberAction}
            fields={[
              { name: "committeeId", label: "Committee *", type: "select", required: true, options: [{ value: "", label: "Select committee" }, ...committees.map((c) => ({ value: c.id, label: c.name }))] },
              { name: "memberName", label: "Member name *", required: true },
              { name: "role", label: "Role *", required: true, defaultValue: "Member" },
              { name: "memberType", label: "Type *", type: "select", defaultValue: "faculty", options: [{ value: "faculty", label: "Faculty" }, { value: "staff", label: "Staff" }, { value: "student", label: "Student" }, { value: "external", label: "External" }] },
            ]}
          />
        </div>
      )}
      {committees.length === 0 ? <Empty title="No committees created yet" body="Add Anti-ragging, IQAC, Grievance, Women's cell, or Discipline committees above." /> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {committees.map((c) => (
            <article key={c.id} className="cos-card flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="cos-mono rounded bg-[var(--m-ground)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--t-fg)]">{pretty(c.kind)}</span>
                <Pill tone={Number(c.open_cases) > 0 ? "warn" : "ok"}>{c.open_cases} open</Pill>
              </div>
              <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">{c.name}</h3>
              {c.mandate && <p className="text-[12.5px] text-[var(--m-muted)]">{c.mandate}</p>}
              <p className="mt-auto border-t border-[var(--m-rule)] pt-3 text-[12px] text-[var(--m-muted)]"><strong className="text-[var(--m-ink)]">{c.members}</strong> members assigned</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ===================================================================== 17. Student Services & Campus Life
export async function CampusLifeBoards({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  if (view === "certificates") {
    const reqs = await campusQueryParams<{ id: string; student_id: string; full_name: string; roll_no: string | null; cert_type: string; purpose: string | null; status: string; requested_on: Date; issued_on: Date | null }>(
      `select r.id, r.student_id, s.full_name, s.roll_no, r.cert_type, r.purpose, r.status, r.requested_on, r.issued_on
         from campus_ops.certificate_requests r join sis.students s on s.id=r.student_id
        where r.college_id=$1 order by (r.status in ('requested','processing','ready')) desc, r.created_at desc`,
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("campus-life")}>
        <div className="cos-card flex flex-wrap items-center justify-between gap-3 p-4 text-[13px] text-[var(--m-muted)]">
          <span>
            Students submit certificate requests from their <strong className="text-[var(--m-ink)]">Student Portal</strong>. Confirm, mark ready, and issue requests here — students are notified automatically.
          </span>
          <Pill tone="info">{reqs.filter((r) => r.status !== "issued" && r.status !== "rejected").length} pending</Pill>
        </div>
        {reqs.length === 0 ? <Empty title="No certificate requests yet" body="When a student requests a bonafide, TC, study & conduct, or NOC certificate from their portal, it appears here for confirmation and issue." /> : (
          <div className="rp-lanes">
            {([["requested", "Requested", "on_hold"], ["processing", "Processing", "sanctioned"], ["ready", "Ready to collect", "published"], ["issued", "Issued", "granted"]] as const).map(([k, label, tone]) => {
              const list = reqs.filter((r) => r.status === k || (k === "issued" && r.status === "rejected"));
              return (
                <section key={k} className="rp-lane" data-t={tone}><header><b>{label}</b><em>{list.length}</em></header>
                  {list.length === 0 ? <p className="rp-none">None</p> : list.map((r) => (
              <article key={r.id} className="cos-card flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={`/org/campus/students/${r.student_id}`} className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]">{r.full_name}</Link>
                    <p className="cos-mono text-[11px] text-[var(--m-muted)]">{r.roll_no ?? "No roll no."} · {pretty(r.cert_type)}</p>
                  </div>
                  <Pill tone={r.status === "issued" ? "ok" : r.status === "ready" ? "info" : r.status === "rejected" ? "bad" : "warn"}>{pretty(r.status)}</Pill>
                </div>
                {r.purpose && <p className="text-[12.5px] text-[var(--m-muted)]">{r.purpose}</p>}
                <p className="cos-mono text-[11px] text-[var(--m-muted)]">Requested {d(r.requested_on)}{r.issued_on ? ` · Issued ${d(r.issued_on)}` : ""}</p>
                {canEdit && r.status !== "issued" && r.status !== "rejected" && (
                  <div className="mt-auto flex flex-wrap gap-2 border-t border-[var(--m-rule)] pt-3">
                    {r.status === "requested" && <OpsActionBtn label="Mark ready" onAct={updateCertificateStatusAction.bind(null, r.id, "ready")} />}
                    <OpsActionBtn label="Issue certificate" tone="primary" onAct={updateCertificateStatusAction.bind(null, r.id, "issued")} />
                    <OpsActionBtn label="Reject" tone="danger" onAct={updateCertificateStatusAction.bind(null, r.id, "rejected")} />
                  </div>
                )}
              </article>
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (view === "scholarships") {
    const rows = await campusQueryParams<{ id: string; student_id: string; full_name: string; scheme_name: string; provider: string; amount: string; status: string; academic_year: string | null }>(
      `select sc.id, sc.student_id, s.full_name, sc.scheme_name, sc.provider, sc.amount::text, sc.status, sc.academic_year
         from campus_ops.scholarships sc join sis.students s on s.id=sc.student_id
        where sc.college_id=$1 order by sc.created_at desc`,
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("campus-life")}>
        {canEdit && (
          <OpsFormPanel
            title="Track student scholarship"
            subtitle="Government fee reimbursement, merit grants, and private scholarships."
            buttonLabel="Add scholarship"
            submitLabel="Save scholarship"
            action={createScholarshipAction}
            fields={[
              { name: "studentId", label: "Student *", type: "student", required: true, wide: true },
              { name: "schemeName", label: "Scheme name *", required: true, placeholder: "JVD / NSP Merit Scholarship" },
              { name: "provider", label: "Provider *", required: true, defaultValue: "State Government" },
              { name: "amount", label: "Amount (₹)", type: "number", defaultValue: "0" },
              { name: "academicYear", label: "Academic year", placeholder: "2026-27" },
              { name: "status", label: "Status", type: "select", defaultValue: "applied", options: [{ value: "applied", label: "Applied" }, { value: "verified", label: "Verified" }, { value: "sanctioned", label: "Sanctioned" }, { value: "disbursed", label: "Disbursed" }, { value: "rejected", label: "Rejected" }] },
            ]}
          />
        )}
        {rows.length === 0 ? <Empty title="No scholarships tracked yet" body="Add a student scholarship application above." /> : (
          <div className="rp-lanes">
            {([["applied", "Applied", "on_hold"], ["verified", "Verified", "sanctioned"], ["sanctioned", "Sanctioned", "published"], ["disbursed", "Disbursed", "granted"]] as const).map(([k, label, tone]) => {
              const list = rows.filter((r) => r.status === k || (k === "disbursed" && r.status === "rejected"));
              return (
                <section key={k} className="rp-lane" data-t={tone}><header><b>{label}</b><em>{list.length}</em></header>
                  {list.length === 0 ? <p className="rp-none">None</p> : list.map((r) => (
              <article key={r.id} className="cos-card flex flex-col gap-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={`/org/campus/students/${r.student_id}`} className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]">{r.full_name}</Link>
                    <p className="text-[12.5px] text-[var(--m-muted)]">{r.scheme_name}</p>
                  </div>
                  <Pill tone={r.status === "disbursed" ? "ok" : r.status === "rejected" ? "bad" : "info"}>{pretty(r.status)}</Pill>
                </div>
                <p className="cos-num text-[20px] text-[var(--m-ink)]">{inr(r.amount)}</p>
                <p className="text-[12px] text-[var(--m-muted)]">{r.provider}{r.academic_year ? ` · ${r.academic_year}` : ""}</p>
              </article>
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (view === "clubs") {
    const [clubs, events] = await Promise.all([
      campusQueryParams<{ id: string; name: string; category: string; members_count: number; description: string | null }>("select id, name, category, members_count, description from campus_ops.clubs where college_id=$1 order by name", [collegeId]),
      campusQueryParams<{ id: string; title: string; category: string; event_on: Date | null; venue: string | null; participants_count: number }>("select id, title, category, event_on, venue, participants_count from campus_ops.campus_events where college_id=$1 order by event_on desc nulls last, created_at desc", [collegeId]),
    ]);
    return (
      <div className="flex flex-col gap-5" style={tintStyle("campus-life")}>
        {canEdit && (
          <div className="grid gap-4 lg:grid-cols-2">
            <OpsFormPanel
              title="Add club, sports team, NSS or NCC unit"
              buttonLabel="Add club / unit"
              submitLabel="Save unit"
              action={createClubAction}
              fields={[
                { name: "name", label: "Name *", required: true, placeholder: "Robotics Club / NSS Unit 1" },
                { name: "category", label: "Category", type: "select", defaultValue: "technical", options: [{ value: "technical", label: "Technical" }, { value: "cultural", label: "Cultural" }, { value: "sports", label: "Sports" }, { value: "nss", label: "NSS" }, { value: "ncc", label: "NCC" }, { value: "literary", label: "Literary" }, { value: "social", label: "Social" }, { value: "other", label: "Other" }] },
                { name: "membersCount", label: "Members", type: "number", defaultValue: "0" },
                { name: "description", label: "Description", type: "textarea" },
              ]}
            />
            <OpsFormPanel
              title="Add campus event"
              buttonLabel="New event"
              submitLabel="Save event"
              action={createCampusEventAction}
              fields={[
                { name: "title", label: "Event title *", required: true, placeholder: "Annual Hackathon / Sports Meet" },
                { name: "category", label: "Category", type: "select", defaultValue: "club", options: [{ value: "club", label: "Club" }, { value: "sports", label: "Sports" }, { value: "nss", label: "NSS" }, { value: "ncc", label: "NCC" }, { value: "cultural", label: "Cultural" }, { value: "workshop", label: "Workshop" }, { value: "hackathon", label: "Hackathon" }, { value: "other", label: "Other" }] },
                { name: "eventOn", label: "Date", type: "date" },
                { name: "venue", label: "Venue" },
                { name: "participantsCount", label: "Participants", type: "number", defaultValue: "0" },
              ]}
            />
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {clubs.map((c) => (
            <article key={c.id} className="cos-card flex flex-col gap-2.5 p-5">
              <Pill tone="ok">{pretty(c.category)}</Pill>
              <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{c.name}</h3>
              {c.description && <p className="text-[12.5px] text-[var(--m-muted)]">{c.description}</p>}
              <p className="mt-auto border-t border-[var(--m-rule)] pt-2.5 text-[12px] text-[var(--m-muted)]"><strong className="text-[var(--m-ink)]">{c.members_count}</strong> members</p>
            </article>
          ))}
        </div>
        {events.length > 0 && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {events.map((e) => (
              <article key={e.id} className="cos-card p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{e.title}</h3>
                  <Pill tone="info">{pretty(e.category)}</Pill>
                </div>
                <p className="cos-mono mt-1.5 text-[11.5px] text-[var(--m-muted)]">{d(e.event_on)}{e.venue ? ` · ${e.venue}` : ""} · {e.participants_count} participants</p>
              </article>
            ))}
          </div>
        )}
        {clubs.length === 0 && events.length === 0 && <Empty title="No clubs or events yet" body="Add clubs, sports teams, NSS/NCC units, and campus events above." />}
      </div>
    );
  }

  if (view === "cocurricular") {
    const logs = await campusQueryParams<{ id: string; student_id: string; full_name: string; activity: string; category: string; achievement: string | null; recorded_on: Date }>(
      `select l.id, l.student_id, s.full_name, l.activity, l.category, l.achievement, l.recorded_on
         from campus_ops.cocurricular_logs l join sis.students s on s.id=l.student_id
        where l.college_id=$1 order by l.recorded_on desc, l.created_at desc`,
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("campus-life")}>
        {canEdit && (
          <OpsFormPanel
            title="Log co-curricular activity"
            subtitle="Automatically syncs into the student's Campus OS profile timeline."
            buttonLabel="Log activity"
            submitLabel="Save activity"
            action={createCocurricularAction}
            fields={[
              { name: "studentId", label: "Student *", type: "student", required: true, wide: true },
              { name: "activity", label: "Activity *", required: true, placeholder: "Smart India Hackathon" },
              { name: "category", label: "Category", type: "select", defaultValue: "competition", options: [{ value: "club", label: "Club" }, { value: "sports", label: "Sports" }, { value: "nss", label: "NSS" }, { value: "ncc", label: "NCC" }, { value: "competition", label: "Competition" }, { value: "volunteering", label: "Volunteering" }, { value: "certification", label: "Certification" }, { value: "other", label: "Other" }] },
              { name: "achievement", label: "Achievement / award", placeholder: "1st runner-up", wide: true },
            ]}
          />
        )}
        {logs.length === 0 ? <Empty title="No co-curricular logs yet" body="Log student sports, NSS/NCC, club, and hackathon achievements above." /> : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {logs.map((l) => (
              <article key={l.id} className="cos-card flex flex-col gap-2 p-5">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/org/campus/students/${l.student_id}`} className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]">{l.full_name}</Link>
                  <Pill tone="ok">{pretty(l.category)}</Pill>
                </div>
                <p className="text-[13px] font-medium text-[var(--m-ink)]">{l.activity}</p>
                {l.achievement && <p className="text-[12.5px] text-[var(--m-accent-ink)]">{l.achievement}</p>}
                <p className="cos-mono text-[11px] text-[var(--m-muted)]">{d(l.recorded_on)}</p>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Surveys & grievances default tab
  const surveys = await campusQueryParams<{ id: string; title: string; audience: string; status: string; responses_count: number; avg_rating: string | null; closes_on: Date | null }>(
    "select id, title, audience, status, responses_count, avg_rating::text, closes_on from campus_ops.surveys where college_id=$1 order by created_at desc",
    [collegeId]
  );
  return (
    <div className="flex flex-col gap-5" style={tintStyle("campus-life")}>
      {canEdit && (
        <div className="grid gap-4 lg:grid-cols-2">
          <OpsFormPanel
            title="Publish feedback survey"
            subtitle="Collect course, faculty, hostel, or campus experience feedback."
            buttonLabel="New survey"
            submitLabel="Publish survey"
            action={createSurveyAction}
            fields={[
              { name: "title", label: "Survey title *", required: true, placeholder: "End-Semester Faculty Feedback" },
              { name: "audience", label: "Audience", type: "select", defaultValue: "students", options: [{ value: "students", label: "Students" }, { value: "faculty", label: "Faculty" }, { value: "parents", label: "Parents" }, { value: "alumni", label: "Alumni" }] },
              { name: "closesOn", label: "Closes on", type: "date" },
              { name: "avgRating", label: "Avg rating (0–5)", type: "number" },
            ]}
          />
          <OpsFormPanel
            title="Submit student grievance"
            subtitle="Automatically routes to the Committees & Compliance workflow."
            buttonLabel="File grievance"
            submitLabel="Route to committee"
            action={submitComplaintAction}
            fields={[
              { name: "category", label: "Category", type: "select", defaultValue: "grievance", options: [{ value: "grievance", label: "Grievance" }, { value: "academic", label: "Academic" }, { value: "facility", label: "Facility" }, { value: "anti_ragging", label: "Anti-ragging" }, { value: "womens_cell", label: "Women's cell" }] },
              { name: "subject", label: "Subject *", required: true },
              { name: "isAnonymous", label: "Anonymous submission", type: "checkbox", wide: true },
              { name: "studentId", label: "Student (optional)", type: "student", wide: true },
              { name: "details", label: "Details *", type: "textarea", required: true },
            ]}
          />
        </div>
      )}
      {surveys.length === 0 ? <Empty title="No surveys published yet" body="Launch a feedback survey above or file a student grievance routed to Committees." /> : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {surveys.map((s) => (
            <article key={s.id} className="cos-card flex flex-col gap-2.5 p-5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{s.title}</h3>
                <Pill tone={s.status === "open" ? "ok" : "neutral"}>{pretty(s.status)}</Pill>
              </div>
              <p className="text-[12.5px] text-[var(--m-muted)]">Audience: <strong className="text-[var(--m-ink)]">{pretty(s.audience)}</strong></p>
              <p className="cos-mono text-[12px] text-[var(--m-muted)]">{s.responses_count} responses{s.avg_rating ? ` · Avg ${s.avg_rating}/5` : ""}{s.closes_on ? ` · Closes ${d(s.closes_on)}` : ""}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ===================================================================== 18. Inventory, Purchase & Assets
export async function InventoryView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  const [depts, vendors] = await Promise.all([
    campusQueryParams<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", [collegeId]),
    campusQueryParams<{ id: string; name: string }>("select id, name from fin.vendors where college_id=$1 and active order by name", [collegeId]),
  ]);

  if (view === "stores") {
    const items = await campusQueryParams<{ id: string; sku: string; name: string; category: string; unit: string; qty_in_stock: number; reorder_level: number; location: string | null }>(
      "select id, sku, name, category, unit, qty_in_stock, reorder_level, location from campus_ops.store_items where college_id=$1 order by (qty_in_stock<=reorder_level) desc, name",
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("inventory")}>
        {canEdit && (
          <OpsFormPanel
            title="Add store item"
            subtitle="Track consumables, lab supplies, stationery, and reorder alerts."
            buttonLabel="Add item"
            submitLabel="Save item"
            action={createStoreItemAction}
            fields={[
              { name: "sku", label: "SKU *", required: true, placeholder: "LAB-OSC-01" },
              { name: "name", label: "Item name *", required: true, placeholder: "Digital Oscilloscope Probes" },
              { name: "category", label: "Category *", required: true, defaultValue: "Lab supplies" },
              { name: "unit", label: "Unit *", required: true, defaultValue: "pcs" },
              { name: "qtyInStock", label: "Qty in stock", type: "number", defaultValue: "10" },
              { name: "reorderLevel", label: "Reorder level", type: "number", defaultValue: "5" },
              { name: "location", label: "Store location", wide: true },
            ]}
          />
        )}
        {items.length === 0 ? <Empty title="Stores are empty" body="Add stock items to track inventory and low-stock alerts." /> : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((it) => {
              const low = it.qty_in_stock <= it.reorder_level;
              return (
                <article key={it.id} className="cos-card flex flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="cos-mono rounded bg-[var(--m-ground)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--t-fg)]">{it.sku}</span>
                    <Pill tone={low ? "bad" : "ok"}>{low ? "Low stock" : "In stock"}</Pill>
                  </div>
                  <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{it.name}</h3>
                  <p className="cos-num text-[24px] leading-none text-[var(--m-ink)]">{it.qty_in_stock} <span className="text-[12px] font-medium text-[var(--m-muted)]">{it.unit}</span></p>
                  {canEdit && (
                    <div className="mt-auto flex items-center gap-2 border-t border-[var(--m-rule)] pt-3">
                      <OpsActionBtn label="−1" onAct={adjustStoreStockAction.bind(null, it.id, -1)} />
                      <OpsActionBtn label="+1" onAct={adjustStoreStockAction.bind(null, it.id, 1)} />
                      <OpsActionBtn label="+10" tone="primary" onAct={adjustStoreStockAction.bind(null, it.id, 10)} />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (view === "assets") {
    const assets = await campusQueryParams<{ id: string; asset_tag: string; name: string; category: string; department: string | null; location: string | null; purchase_cost: string; status: string }>(
      `select a.id, a.asset_tag, a.name, a.category, d.name department, a.location, a.purchase_cost::text, a.status
         from campus_ops.assets a left join acad.departments d on d.id=a.department_id
        where a.college_id=$1 order by a.created_at desc`,
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("inventory")}>
        {canEdit && (
          <OpsFormPanel
            title="Tag new asset"
            subtitle="Received purchase requests also auto-register tagged assets here."
            buttonLabel="Tag asset"
            submitLabel="Save asset"
            action={createAssetAction}
            fields={[
              { name: "assetTag", label: "Asset tag *", required: true, placeholder: "AST-CSE-2026-01" },
              { name: "name", label: "Asset name *", required: true, placeholder: "Dell OptiPlex Lab Workstation" },
              { name: "category", label: "Category", defaultValue: "Equipment" },
              { name: "departmentId", label: "Department", type: "select", options: [{ value: "", label: "Central" }, ...depts.map((x) => ({ value: x.id, label: x.name }))] },
              { name: "location", label: "Room / block" },
              { name: "purchaseCost", label: "Cost (₹)", type: "number", defaultValue: "0" },
              { name: "purchasedOn", label: "Purchased on", type: "date" },
            ]}
          />
        )}
        {assets.length === 0 ? <Empty title="No tagged assets yet" body="Tag assets above or mark a purchase request as Received." /> : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {assets.map((a) => (
              <article key={a.id} className="cos-card flex flex-col gap-2.5 p-5">
                <div className="flex items-start justify-between gap-2">
                  <span className="cos-mono rounded bg-[var(--m-ground)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--t-fg)]">{a.asset_tag}</span>
                  <Pill tone={a.status === "in_use" ? "ok" : a.status === "maintenance" ? "bad" : "info"}>{pretty(a.status)}</Pill>
                </div>
                <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{a.name}</h3>
                <p className="text-[12.5px] text-[var(--m-muted)]">{[a.department, a.location].filter(Boolean).join(" · ") || a.category}</p>
                <p className="cos-mono mt-auto pt-2 text-[12px] font-semibold text-[var(--m-ink)]">{inr(a.purchase_cost)}</p>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view === "maintenance") {
    const [assets, tickets] = await Promise.all([
      campusQueryParams<{ id: string; asset_tag: string; name: string }>("select id, asset_tag, name from campus_ops.assets where college_id=$1 order by asset_tag", [collegeId]),
      campusQueryParams<{ id: string; asset_id: string; asset_tag: string; asset_name: string; issue: string; vendor_name: string | null; cost: string; status: string; reported_on: Date }>(
        `select m.id, m.asset_id, a.asset_tag, a.name asset_name, m.issue, m.vendor_name, m.cost::text, m.status, m.reported_on
           from campus_ops.asset_maintenance m join campus_ops.assets a on a.id=m.asset_id
          where m.college_id=$1 order by m.created_at desc`,
        [collegeId]
      ),
    ]);
    return (
      <div className="flex flex-col gap-5" style={tintStyle("inventory")}>
        {canEdit && (
          <OpsFormPanel
            title="Open maintenance ticket"
            subtitle="Automatically marks the linked asset as Under Maintenance."
            buttonLabel="New ticket"
            submitLabel="Open ticket"
            action={createMaintenanceAction}
            fields={[
              { name: "assetId", label: "Asset *", type: "select", required: true, options: [{ value: "", label: "Select asset" }, ...assets.map((a) => ({ value: a.id, label: `${a.asset_tag} — ${a.name}` }))] },
              { name: "vendorName", label: "Service vendor" },
              { name: "cost", label: "Cost (₹)", type: "number", defaultValue: "0" },
              { name: "issue", label: "Issue details *", type: "textarea", required: true },
            ]}
          />
        )}
        {tickets.length === 0 ? <Empty title="No maintenance tickets" body="Open a repair ticket for any tagged asset above." /> : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {tickets.map((t) => (
              <article key={t.id} className="cos-card flex flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="cos-mono text-[11px] font-semibold text-[var(--t-fg)]">{t.asset_tag}</span>
                    <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{t.asset_name}</h3>
                  </div>
                  <Pill tone={t.status === "resolved" ? "ok" : "warn"}>{pretty(t.status)}</Pill>
                </div>
                <p className="text-[13px] text-[var(--m-muted)]">{t.issue}</p>
                {canEdit && t.status !== "resolved" && (
                  <div className="mt-auto border-t border-[var(--m-rule)] pt-3">
                    <OpsActionBtn label="Mark resolved" tone="primary" onAct={resolveMaintenanceAction.bind(null, t.id, t.asset_id)} />
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Purchase requests default tab
  const prs = await campusQueryParams<{ id: string; request_no: string; item_name: string; department: string | null; vendor: string | null; quantity: number; estimated_cost: string; status: string }>(
    `select p.id, p.request_no, p.item_name, d.name department, v.name vendor, p.quantity, p.estimated_cost::text, p.status
       from campus_ops.purchase_requests p
       left join acad.departments d on d.id=p.department_id
       left join fin.vendors v on v.id=p.vendor_id
      where p.college_id=$1 order by p.created_at desc`,
    [collegeId]
  );
  return (
    <div className="flex flex-col gap-5" style={tintStyle("inventory")}>
      {canEdit && (
        <OpsFormPanel
          title="Raise purchase request"
          subtitle="Links directly to Finance vendors. Marking a request Received auto-tags it in Assets."
          buttonLabel="New request"
          submitLabel="Submit request"
          action={createPurchaseRequestAction}
          fields={[
            { name: "itemName", label: "Item / equipment *", required: true, placeholder: "Projector for Seminar Hall B" },
            { name: "departmentId", label: "Department", type: "select", options: [{ value: "", label: "Central" }, ...depts.map((x) => ({ value: x.id, label: x.name }))] },
            { name: "vendorId", label: "Vendor (from Finance)", type: "select", options: [{ value: "", label: "Select vendor (optional)" }, ...vendors.map((x) => ({ value: x.id, label: x.name }))] },
            { name: "quantity", label: "Quantity", type: "number", defaultValue: "1" },
            { name: "estimatedCost", label: "Estimated cost (₹)", type: "number", defaultValue: "0" },
            { name: "justification", label: "Justification", type: "textarea" },
          ]}
        />
      )}
      {prs.length === 0 ? <Empty title="No purchase requests yet" body="Raise a purchase request linked to your Finance vendors above." /> : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {prs.map((p) => (
            <article key={p.id} className="cos-card flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="cos-mono text-[11px] font-semibold text-[var(--t-fg)]">{p.request_no}</span>
                  <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{p.item_name}</h3>
                </div>
                <Pill tone={p.status === "received" ? "ok" : p.status === "rejected" ? "bad" : "warn"}>{pretty(p.status)}</Pill>
              </div>
              <p className="text-[12.5px] text-[var(--m-muted)]">Qty {p.quantity} · <strong className="text-[var(--m-ink)]">{inr(p.estimated_cost)}</strong>{p.vendor ? ` · ${p.vendor}` : ""}</p>
              {p.department && <p className="text-[12px] text-[var(--m-muted)]">{p.department}</p>}
              {canEdit && p.status !== "received" && p.status !== "rejected" && (
                <div className="mt-auto flex flex-wrap gap-2 border-t border-[var(--m-rule)] pt-3">
                  {p.status === "requested" && <OpsActionBtn label="Approve" onAct={updatePurchaseStatusAction.bind(null, p.id, "approved")} />}
                  {p.status === "approved" && <OpsActionBtn label="Mark ordered" onAct={updatePurchaseStatusAction.bind(null, p.id, "ordered")} />}
                  <OpsActionBtn label="Received → Asset" tone="primary" onAct={updatePurchaseStatusAction.bind(null, p.id, "received")} />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
