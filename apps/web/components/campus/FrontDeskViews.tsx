import "./research.css";
import "./inventory.css";
import { campusQueryParams } from "@/lib/campus/db";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";
import { OpsActionBtn, OpsFormPanel } from "./OpsFormPanel";
import { checkInVisitorAction, checkOutVisitorAction, publishCircularAction } from "@/app/org/campus/ops-actions";
import { DigitalGatePassForm, InboxComposeForm, PtmScheduleForm } from "./FrontDeskForms";
import { DigitalGatePassCard, type GatePassCardData } from "./DigitalGatePassCard";
import { SecurityGateDesk, type ScanLogItem } from "./SecurityGateDesk";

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
const toIso = (v: Date | string | null) => (v ? (v instanceof Date ? v.toISOString() : String(v)) : null);
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

interface RawPassRow {
  id: string;
  pass_code: string | null;
  student_id: string | null;
  person_name: string;
  roll_no: string | null;
  department: string | null;
  kind: string;
  reason: string;
  exit_period: string | null;
  attendance_note: string | null;
  status: string;
  issued_at: Date;
  exited_at: Date | null;
  returned_at: Date | null;
  valid_until: Date | null;
  issued_by_name: string | null;
  scanned_by_out: string | null;
  scanned_by_in: string | null;
  parent_phone: string | null;
}

function mapPass(p: RawPassRow): GatePassCardData {
  return {
    id: p.id,
    passCode: p.pass_code ?? `GP-${p.id.slice(0, 8).toUpperCase()}`,
    studentId: p.student_id,
    personName: p.person_name,
    rollNo: p.roll_no,
    department: p.department,
    kind: p.kind,
    reason: p.reason,
    exitPeriod: p.exit_period,
    attendanceNote: p.attendance_note,
    status: p.status,
    issuedAt: toIso(p.issued_at) ?? new Date().toISOString(),
    exitedAt: toIso(p.exited_at),
    returnedAt: toIso(p.returned_at),
    validUntil: toIso(p.valid_until),
    issuedByName: p.issued_by_name,
    scannedByOut: p.scanned_by_out,
    scannedByIn: p.scanned_by_in,
    parentPhone: p.parent_phone,
  };
}

const PASS_SELECT = `
  select gp.id, gp.pass_code, gp.student_id, gp.person_name, s.roll_no, d.name department,
         gp.kind, gp.reason, gp.exit_period, gp.attendance_note, gp.status,
         gp.issued_at, gp.exited_at, gp.returned_at, gp.valid_until,
         gp.issued_by_name, gp.scanned_by_out, gp.scanned_by_in, gp.parent_phone
    from campus_ops.gate_passes gp
    left join sis.students s on s.id=gp.student_id
    left join acad.programs pr on pr.id=s.program_id
    left join acad.departments d on d.id=pr.department_id
`;

/** Complete Front Desk & Digital Security Gate Pass ecosystem. */
export async function FrontDeskBoards({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  const depts = await campusQueryParams<{ id: string; name: string }>(
    "select id, name from acad.departments where college_id=$1 order by name",
    [collegeId]
  );

  // ------------------------------------------------------------------ Digital Gate Passes (Admin History + QR Pass Cards)
  if (view === "passes") {
    const passes = await campusQueryParams<RawPassRow>(
      `${PASS_SELECT} where gp.college_id=$1 order by (gp.status in ('issued','exited')) desc, gp.issued_at desc limit 80`,
      [collegeId]
    );
    const items = passes.map(mapPass);
    const openCnt = items.filter((p) => p.status === "issued" || p.status === "exited").length;
    const outCnt = items.filter((p) => p.status === "exited").length;

    return (
      <div className="flex flex-col gap-5" style={tintStyle("front-desk")}>
        {canEdit && <DigitalGatePassForm />}
        {items.length > 0 && (
          <div className="cos-card flex flex-wrap items-center gap-2 px-5 py-3 text-[12.5px]">
            <Pill tone="info">{openCnt} active</Pill>
            <Pill tone={outCnt > 0 ? "warn" : "neutral"}>{outCnt} off campus now</Pill>
            <Pill tone="ok">{items.filter((p) => p.status === "returned").length} returned</Pill>
            <span className="ml-auto text-[var(--m-muted)]">Complete admin digital pass history ({items.length})</span>
          </div>
        )}
        {items.length === 0 ? (
          <Empty title="No digital gate passes yet" body="Issue a QR gate pass above for students, staff, visitors, or vendors." />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((p) => (
              <DigitalGatePassCard key={p.id} pass={p} canEdit={canEdit} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ Security Gate Desk (Scanner + Quick Entry + History)
  if (view === "security") {
    const [activeRows, logRows] = await Promise.all([
      campusQueryParams<RawPassRow>(
        `${PASS_SELECT} where gp.college_id=$1 and gp.status in ('issued','exited') order by (gp.status='exited') desc, gp.issued_at desc limit 40`,
        [collegeId]
      ),
      campusQueryParams<{
        id: string;
        action: string;
        subject_name: string;
        subject_kind: string;
        pass_code: string | null;
        actor_name: string;
        note: string | null;
        created_at: Date;
      }>(
        `select id, action, subject_name, subject_kind, pass_code, actor_name, note, created_at
           from campus_ops.gate_scan_logs
          where college_id=$1
          order by created_at desc
          limit 60`,
        [collegeId]
      ),
    ]);

    const scanHistory: ScanLogItem[] = logRows.map((l) => ({
      id: l.id,
      action: l.action,
      subjectName: l.subject_name,
      subjectKind: l.subject_kind,
      passCode: l.pass_code,
      actorName: l.actor_name,
      note: l.note,
      createdAt: toIso(l.created_at) ?? new Date().toISOString(),
    }));

    return (
      <div style={tintStyle("front-desk")}>
        <SecurityGateDesk
          canEdit={canEdit}
          activePasses={activeRows.map(mapPass)}
          scanHistory={scanHistory}
        />
      </div>
    );
  }

  // ------------------------------------------------------------------ Circulars & Notices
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
          <div className="flex flex-col gap-5">
            {[["Pinned", items.filter((c) => c.pinned)], ["Notices", items.filter((c) => !c.pinned)]].map(([label, list]) => (list as typeof items).length === 0 ? null : (
              <section key={label as string}><h2 className="al-year"><span>{label as string}</span><small>{(list as typeof items).length}</small></h2>
                <div className="fd-board" data-pin={label === "Pinned"}>{(list as typeof items).map((c) => (
                  <article key={c.id} className="fd-note" data-pin={c.pinned}>
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="fd-aud">{c.pinned ? "Pinned · " : ""}{pretty(c.audience)}{c.department ? ` · ${c.department}` : ""}</span><span className="cos-mono text-[11px] text-[var(--m-muted)]">{d(c.published_on)}</span></div>
                    <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">{c.title}</h3>
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--m-muted)]">{c.body}</p>
                  </article>))}</div></section>))}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ Parent-Teacher Meets (Auto-fill + Parent SMS Log)
  if (view === "ptm") {
    const ptms = await campusQueryParams<{
      id: string;
      student_id: string | null;
      student_name: string | null;
      parent_name: string | null;
      parent_phone: string | null;
      sms_status: string | null;
      department: string | null;
      scheduled_on: Date;
      slot_time: string | null;
      agenda: string | null;
      status: string;
    }>(
      `select p.id, p.student_id, s.full_name student_name, p.parent_name, p.parent_phone, p.sms_status,
              d.name department, p.scheduled_on, p.slot_time, p.agenda, p.status
         from campus_ops.ptm_meetings p
         left join sis.students s on s.id=p.student_id
         left join acad.departments d on d.id=p.department_id
        where p.college_id=$1
        order by p.scheduled_on desc, p.created_at desc`,
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("front-desk")}>
        {canEdit && <PtmScheduleForm departments={depts} />}
        {ptms.length === 0 ? <Empty title="No PTMs scheduled" body="Schedule an individual or department parent-teacher meeting above." /> : (
          <div className="fd-days">
            {[...Map.groupBy(ptms, (p) => new Date(p.scheduled_on).toDateString())].map(([day, list]) => (
              <section key={day} className="fd-day"><div className="fd-date"><b>{new Date(day).getDate()}</b><small>{new Date(day).toLocaleDateString("en-IN", { month: "short", weekday: "short" })}</small></div>
                <div className="fd-items">{list.map((p) => (
                  <article key={p.id} className="cos-card flex flex-col gap-2 p-4">
                    <div className="flex items-start justify-between gap-2"><p className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">{p.student_name ?? p.department ?? "Department PTM"}</p><Pill tone="info">{pretty(p.status)}</Pill></div>
                    {p.parent_name && <p className="text-[12.5px] text-[var(--m-ink)]">Parent: <strong>{p.parent_name}</strong>{p.parent_phone ? ` · ${p.parent_phone}` : ""}</p>}
                    <p className="cos-mono text-[11.5px] text-[var(--m-muted)]">{p.slot_time ?? "Time to be confirmed"}</p>
                    {p.agenda && <p className="text-[12.5px] text-[var(--m-muted)]">{p.agenda}</p>}
                    {p.parent_phone && <p className="cos-mono rounded bg-[#eef1fb] px-2.5 py-1 text-[10.5px] font-semibold text-[#0c1020]">SMS {p.sms_status === "sent" ? "sent" : "logged"} → {p.parent_phone}</p>}
                  </article>))}</div></section>))}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ Messaging Inbox (Dropdown To + Specific Staff)
  if (view === "inbox") {
    const msgs = await campusQueryParams<{ id: string; sender_name: string; recipient_group: string; subject: string; body: string; status: string; created_at: Date }>(
      "select id, sender_name, recipient_group, subject, body, status, created_at from campus_ops.inbox_messages where college_id=$1 order by created_at desc limit 60",
      [collegeId]
    );
    return (
      <div className="flex flex-col gap-5" style={tintStyle("front-desk")}>
        {canEdit && <InboxComposeForm />}
        {msgs.length === 0 ? <Empty title="Inbox is clear" body="Compose an internal message above." /> : (
          <ul className="fd-mail">{msgs.map((m) => (
            <li key={m.id}><span className="fd-av" aria-hidden>{m.sender_name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
              <div><b>{m.subject}</b><small>{m.sender_name} to {m.recipient_group}</small><p>{m.body}</p></div><time>{dtShort(m.created_at)}</time></li>))}</ul>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ Visitors Default Tab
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
        <div className="rp-lanes">
          {([["in", "On campus now"], ["out", "Left"]] as const).map(([k, label]) => {
            const list = visitors.filter((v) => (k === "in" ? !v.checked_out_at : !!v.checked_out_at));
            return (
              <section key={k} className="rp-lane" data-t={k === "in" ? "active" : "completed"}><header><b>{label}</b><em>{list.length}</em></header>
                {list.length === 0 ? <p className="rp-none">{k === "in" ? "Nobody is inside" : "None yet"}</p> : list.map((v) => (
            <article key={v.id} className="cos-card flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">{v.visitor_name}</h3>
                  <p className="cos-mono text-[11px] text-[var(--m-muted)]">{v.badge_no ? `Badge ${v.badge_no} · ` : ""}In {dtShort(v.checked_in_at)}{v.checked_out_at ? ` · Out ${dtShort(v.checked_out_at)}` : ""}</p>
                </div>
                <Pill tone={v.checked_out_at ? "neutral" : "ok"}>{v.checked_out_at ? "Left" : "On campus"}</Pill>
              </div>
              <p className="text-[13px] text-[var(--m-muted)]">{v.purpose}{v.meeting_with ? ` · Meeting ${v.meeting_with}` : ""}</p>
              {canEdit && !v.checked_out_at && (
                <div className="mt-auto border-t border-[var(--m-rule)] pt-3">
                  <OpsActionBtn label="Check out visitor" onAct={checkOutVisitorAction.bind(null, v.id)} />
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
