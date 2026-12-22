import Link from "next/link";
import { ArrowRight, BedDouble, Building2, MessageSquareWarning } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { HostelSetup } from "./HostelSetup";
import { decryptPii } from "@/lib/campus/pii-read";
import { EmptyState, Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";
import { OpsFormPanel } from "./OpsFormPanel";
import { createHostelRequestAction } from "@/app/org/campus/hostel/actions";
import {
  AllotRoomForm,
  FeeDueCardGrid,
  HostelTimingsEditor,
  MessMenuEditor,
  ResidentCardGrid,
  ResolveComplaintButton,
  type FeeDueCardItem,
  type HostelTimingsData,
  type ResidentCardItem,
} from "./HostelCards";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MEALS = ["breakfast", "lunch", "snacks", "dinner"] as const;

/** Derives floor number from Indian hostel room numbers like "101" -> 1, "204" -> 2, "003" -> 0. */
function inferFloor(roomNo: string | null): number | null {
  if (!roomNo) return null;
  const digits = roomNo.replace(/[^0-9]/g, "");
  if (digits.length >= 3) return Number(digits[0]);
  if (digits.length > 0) return 0;
  return null;
}

const fmtDate = (d: Date | string | null) => {
  if (!d) return "—";
  const dt = new Date(d);
  return Number.isNaN(dt.getTime())
    ? String(d)
    : dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

/** Complete end-to-end card-based Hostel workspace: Blocks, Residents, Allotment Requests, Fee Dues & Alerts, Mess Menu & Timings, Complaints. */
export async function HostelBoards({
  collegeId,
  view,
  blockFilter,
  canEdit,
}: {
  collegeId: string;
  view: string;
  blockFilter?: string;
  canEdit: boolean;
}) {
  const blocks = await campusQueryParams<{ id: string; name: string; kind: string; rooms: string; beds: string; occupied: string; complaints: string }>(
    `select b.id, b.name, b.kind,
            count(distinct r.id)::text rooms,
            coalesce(sum(r.capacity), 0)::text beds,
            (select count(*) from campus.student_services v where v.college_id=$1 and v.residence='hostel' and v.hostel_block=b.name)::text occupied,
            (select count(*) from hostel.complaints c join campus.student_services v on v.student_id=c.student_id where c.college_id=$1 and c.status<>'resolved' and v.hostel_block=b.name)::text complaints
       from hostel.blocks b
       left join hostel.rooms r on r.block_id=b.id
      where b.college_id=$1
      group by b.id, b.name, b.kind
      order by b.name`,
    [collegeId]
  );
  const blockNames = blocks.map((b) => b.name);

  // ------------------------------------------------------------------ Residents (Cards)
  if (view === "residents") {
    const raw = await campusQueryParams<{
      id: string;
      full_name: string;
      roll_no: string | null;
      programme: string | null;
      block: string | null;
      block_kind: string | null;
      room_no: string | null;
      phone_enc: string | null;
      email: string | null;
      parent_phone_enc: string | null;
      allocated_floor: number | null;
      entry_date: Date | null;
      fee_due: string | null;
    }>(
      `select s.id, s.full_name, s.roll_no, p.name programme,
              v.hostel_block block, b.kind block_kind, v.room_no,
              s.phone_enc, s.email,
              (select g.phone_enc from sis.guardians g where g.student_id=s.id and g.phone_enc is not null limit 1) parent_phone_enc,
              (select hr.allocated_floor from campus_ops.hostel_requests hr where hr.student_id=s.id and hr.status='approved' order by hr.updated_at desc limit 1) allocated_floor,
              (select hr.entry_date from campus_ops.hostel_requests hr where hr.student_id=s.id and hr.status='approved' order by hr.updated_at desc limit 1) entry_date,
              (select coalesce(sum(l.amount_due - l.amount_paid), 0)::text from fin.fee_ledger l where l.student_id=s.id and l.college_id=$1 and l.fee_type in ('hostel','mess') and l.amount_due > l.amount_paid) fee_due
         from campus.student_services v
         join sis.students s on s.id=v.student_id
         left join acad.programs p on p.id=s.program_id
         left join hostel.blocks b on b.college_id=$1 and b.name=v.hostel_block
        where v.college_id=$1 and v.residence='hostel'
        order by v.hostel_block, v.room_no, s.full_name
        limit 2000`,
      [collegeId]
    );

    if (raw.length === 0) {
      return <EmptyState title="No hostel residents yet" body="Approve requests from Admissions or allot rooms to populate resident cards." />;
    }

    const items: ResidentCardItem[] = raw.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      rollNo: r.roll_no,
      programme: r.programme,
      block: r.block ?? "—",
      blockKind: r.block_kind,
      floor: r.allocated_floor ?? inferFloor(r.room_no),
      roomNo: r.room_no ?? "—",
      phone: decryptPii(r.phone_enc),
      email: r.email,
      parentPhone: decryptPii(r.parent_phone_enc),
      entryDate: r.entry_date ? (r.entry_date instanceof Date ? r.entry_date.toISOString() : String(r.entry_date)) : null,
      feeDue: Number(r.fee_due ?? 0),
    }));

    return <ResidentCardGrid rows={items} blocks={blockNames} initialBlock={blockFilter ?? ""} />;
  }

  // ------------------------------------------------------------------ Requests & Allotment
  if (view === "requests") {
    const reqs = await campusQueryParams<{
      id: string;
      student_id: string;
      full_name: string;
      roll_no: string | null;
      programme: string | null;
      preferred_block: string | null;
      allocated_block: string | null;
      allocated_floor: number | null;
      allocated_room: string | null;
      entry_date: Date | null;
      status: string;
      source: string;
      notes: string | null;
      created_at: Date;
    }>(
      `select hr.id, hr.student_id, s.full_name, s.roll_no, p.name programme,
              hr.preferred_block, hr.allocated_block, hr.allocated_floor, hr.allocated_room,
              hr.entry_date, hr.status, hr.source, hr.notes, hr.created_at
         from campus_ops.hostel_requests hr
         join sis.students s on s.id=hr.student_id
         left join acad.programs p on p.id=s.program_id
        where hr.college_id=$1
        order by (hr.status='pending') desc, hr.created_at desc`,
      [collegeId]
    );

    return (
      <div className="flex flex-col gap-5" style={tintStyle("hostel")}>
        {canEdit && (
          <OpsFormPanel
            title="Refer student to Hostel Admin"
            subtitle="Students requesting hostel during Admission automatically appear below. You can also submit a manual request here."
            buttonLabel="New request"
            submitLabel="Send to Hostel Admin"
            action={createHostelRequestAction}
            fields={[
              { name: "studentId", label: "Student *", type: "student", required: true, wide: true },
              {
                name: "preferredBlock",
                label: "Preferred block",
                type: "select",
                options: [{ value: "", label: "Any available block" }, ...blockNames.map((b) => ({ value: b, label: `Block ${b}` }))],
              },
              { name: "notes", label: "Notes / preferences", placeholder: "Needs ground floor or AC room" },
            ]}
          />
        )}

        {reqs.length === 0 ? (
          <EmptyState
            title="No allotment requests right now"
            body="When a student chooses Hostel in Admissions without a room number, or when you add a manual request above, it appears here for Hostel Admin approval."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {reqs.map((r) => (
              <article key={r.id} className="cos-card flex h-full flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/org/campus/students/${r.student_id}`}
                      className="block truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]"
                    >
                      {r.full_name}
                    </Link>
                    <p className="cos-mono truncate text-[11px] text-[var(--m-muted)]">
                      {r.roll_no ?? "No roll no."} · {r.source}
                    </p>
                  </div>
                  <Pill tone={r.status === "approved" ? "ok" : r.status === "rejected" ? "bad" : "warn"}>
                    {r.status}
                  </Pill>
                </div>

                {r.programme && <p className="text-[12.5px] text-[var(--m-muted)]">{r.programme}</p>}
                {r.notes && <p className="text-[12.5px] text-[var(--m-ink)]">{r.notes}</p>}

                {r.status === "approved" ? (
                  <p className="cos-mono mt-auto rounded-lg border border-[#cfd6f7] bg-[#eef1fb] px-3 py-2 text-[11.5px] font-semibold text-[#0c1020]">
                    Allotted: Block {r.allocated_block}, Floor {r.allocated_floor ?? "—"}, Room {r.allocated_room}
                    {r.entry_date ? ` · Entry ${fmtDate(r.entry_date)}` : ""}
                  </p>
                ) : canEdit && r.status === "pending" ? (
                  <div className="mt-auto">
                    <AllotRoomForm requestId={r.id} blocks={blockNames} defaultBlock={r.preferred_block} />
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ Fee Dues & Alerts (Finance -> Hostel Admin -> Student)
  if (view === "fees") {
    const raw = await campusQueryParams<{
      id: string;
      student_id: string;
      full_name: string;
      roll_no: string | null;
      block: string | null;
      room_no: string | null;
      fee_type: string;
      amount_due: string;
      amount_paid: string;
      pending: string;
      due_on: Date | null;
      referred: boolean;
    }>(
      `select l.id, l.student_id, s.full_name, s.roll_no, v.hostel_block block, v.room_no,
              l.fee_type, l.amount_due::text, l.amount_paid::text,
              (l.amount_due - l.amount_paid)::text pending,
              l.due_on,
              exists(select 1 from campus_ops.hostel_fee_referrals r where r.fee_ledger_id=l.id) referred
         from fin.fee_ledger l
         join sis.students s on s.id=l.student_id
         left join campus.student_services v on v.student_id=s.id
        where l.college_id=$1
          and l.fee_type in ('hostel', 'mess')
          and l.amount_due > l.amount_paid
        order by l.due_on asc nulls last, (l.amount_due - l.amount_paid) desc
        limit 600`,
      [collegeId]
    );

    const items: FeeDueCardItem[] = raw.map((r) => ({
      id: r.id,
      studentId: r.student_id,
      fullName: r.full_name,
      rollNo: r.roll_no,
      block: r.block,
      roomNo: r.room_no,
      feeType: r.fee_type,
      amountDue: Number(r.amount_due ?? 0),
      amountPaid: Number(r.amount_paid ?? 0),
      pending: Number(r.pending ?? 0),
      dueOn: r.due_on ? (r.due_on instanceof Date ? r.due_on.toISOString() : String(r.due_on)) : null,
      referred: r.referred,
    }));

    return <FeeDueCardGrid rows={items} canEdit={canEdit} />;
  }

  // ------------------------------------------------------------------ Mess Menu & Timings
  if (view === "menu") {
    const [menuRows, [timingRow]] = await Promise.all([
      campusQueryParams<{ weekday: number; meal: string; items: string }>(
        "select weekday, meal, items from hostel.mess_menu where college_id=$1 order by weekday, meal",
        [collegeId]
      ),
      campusQueryParams<{
        morning_open: string;
        curfew_time: string;
        breakfast_time: string;
        lunch_time: string;
        snacks_time: string;
        dinner_time: string;
        visitor_hours: string;
        warden_name: string | null;
        warden_phone: string | null;
      }>("select * from campus_ops.hostel_timings where college_id=$1 limit 1", [collegeId]),
    ]);

    const initialTimings: HostelTimingsData = {
      morningOpen: timingRow?.morning_open ?? "05:30 AM",
      curfewTime: timingRow?.curfew_time ?? "09:30 PM",
      breakfastTime: timingRow?.breakfast_time ?? "07:30 AM – 09:00 AM",
      lunchTime: timingRow?.lunch_time ?? "12:30 PM – 02:00 PM",
      snacksTime: timingRow?.snacks_time ?? "04:30 PM – 05:30 PM",
      dinnerTime: timingRow?.dinner_time ?? "07:30 PM – 09:00 PM",
      visitorHours: timingRow?.visitor_hours ?? "04:00 PM – 06:30 PM (Weekends 10:00 AM – 05:00 PM)",
      wardenName: timingRow?.warden_name ?? "",
      wardenPhone: timingRow?.warden_phone ?? "",
    };

    const byDayMeal = new Map<string, string>();
    for (const r of menuRows) byDayMeal.set(`${r.weekday}:${r.meal}`, r.items);

    const todayIdx = ((new Date().getDay() + 6) % 7) + 1;

    return (
      <div className="flex flex-col gap-5" style={tintStyle("hostel")}>
        <HostelTimingsEditor initial={initialTimings} canEdit={canEdit} />
        {canEdit && <MessMenuEditor />}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {WEEKDAYS.map((dayName, i) => {
            const wd = i + 1;
            const isToday = wd === todayIdx;
            return (
              <article
                key={dayName}
                className={`cos-card flex flex-col gap-3 p-5 ${isToday ? "ring-2 ring-[var(--m-accent)]" : ""}`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-[var(--m-rule)] pb-2.5">
                  <h3 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">
                    {dayName}
                  </h3>
                  {isToday && <Pill tone="ok">Today</Pill>}
                </div>
                <dl className="flex flex-col gap-2.5 text-[12.5px]">
                  {MEALS.map((meal) => (
                    <div key={meal}>
                      <dt className="cos-mono text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--t-fg)]">
                        {meal}
                      </dt>
                      <dd className="mt-0.5 leading-snug text-[var(--m-ink)]">
                        {byDayMeal.get(`${wd}:${meal}`) ?? <span className="text-[var(--m-muted)]">Not set</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ Complaints (Cards)
  if (view === "complaints") {
    const rows = await campusQueryParams<{
      id: string;
      student_id: string;
      roll_no: string | null;
      full_name: string;
      block: string | null;
      room_no: string | null;
      allocated_floor: number | null;
      category: string;
      body: string;
      status: string;
      resolution_note: string | null;
      linked_ops_complaint_id: string | null;
      created_at: Date;
      resolved_at: Date | null;
    }>(
      `select h.id, h.student_id, s.roll_no, s.full_name, v.hostel_block block, v.room_no,
              (select hr.allocated_floor from campus_ops.hostel_requests hr where hr.student_id=s.id and hr.status='approved' order by hr.updated_at desc limit 1) allocated_floor,
              h.category, h.body, h.status, h.resolution_note, h.linked_ops_complaint_id, h.created_at, h.resolved_at
         from hostel.complaints h
         join sis.students s on s.id=h.student_id
         left join campus.student_services v on v.student_id=s.id
        where h.college_id=$1
        order by (h.status<>'resolved') desc, h.created_at desc
        limit 200`,
      [collegeId]
    );

    if (rows.length === 0) {
      return <EmptyState title="No hostel complaints" body="Student room, maintenance, and mess complaints appear here." />;
    }

    const openCnt = rows.filter((r) => r.status !== "resolved").length;
    const resolvedCnt = rows.length - openCnt;

    return (
      <div className="flex flex-col gap-4" style={tintStyle("hostel")}>
        <div className="cos-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <Pill tone={openCnt > 0 ? "warn" : "ok"}>{openCnt} open</Pill>
            <Pill tone="neutral">{resolvedCnt} resolved</Pill>
            <span className="text-[var(--m-muted)]">
              Student complaints alert Hostel Admin &amp; College Admin live, appear on the Home dashboard, and notify the student when resolved.
            </span>
          </div>
          <Link
            href="/org/campus#hostel-complaints"
            className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-[var(--m-accent-ink)] hover:text-[var(--m-ink)]"
          >
            College Admin dashboard <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((c) => {
            const floor = c.allocated_floor ?? inferFloor(c.room_no);
            return (
              <article key={c.id} className="cos-card flex h-full flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/org/campus/students/${c.student_id}`}
                      className="block truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]"
                    >
                      {c.full_name}
                    </Link>
                    <p className="cos-mono truncate text-[11px] text-[var(--m-muted)]">
                      {c.roll_no ?? "No roll no."}
                      {c.block ? ` · Block ${c.block}` : ""}
                      {floor !== null ? ` · Floor ${floor}` : ""}
                      {c.room_no ? ` · Room ${c.room_no}` : ""}
                    </p>
                  </div>
                  <Pill tone={c.status === "resolved" ? "ok" : "warn"}>{c.status}</Pill>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="cos-mono w-fit rounded bg-[var(--m-ground)] px-2 py-0.5 text-[10.5px] font-semibold uppercase text-[var(--t-fg)]">
                    {c.category}
                  </span>
                  {c.linked_ops_complaint_id && (
                    <span className="cos-mono rounded bg-[#eef1fb] px-2 py-0.5 text-[10.5px] font-semibold text-[#0c1020]">
                      Escalated
                    </span>
                  )}
                </div>
                <p className="text-[13px] leading-relaxed text-[var(--m-muted)]">{c.body}</p>
                {c.status === "resolved" && c.resolution_note && (
                  <p className="rounded-lg border border-[#cfd6f7] bg-[#eef1fb] px-3 py-2 text-[12px] text-[#0c1020]">
                    <strong>Note:</strong> {c.resolution_note}
                  </p>
                )}
                <div className="mt-auto flex flex-col gap-2 border-t border-[var(--m-rule)] pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="cos-mono text-[11px] text-[var(--m-muted)]">
                      Raised {fmtDate(c.created_at)}
                      {c.resolved_at ? ` · Resolved ${fmtDate(c.resolved_at)}` : ""}
                    </span>
                  </div>
                  {canEdit && c.status !== "resolved" && <ResolveComplaintButton id={c.id} />}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ Blocks (Default Card Grid)
  const setup = canEdit ? <HostelSetup open={blocks.length === 0} blocks={blocks.map((b) => ({ id: b.id, name: b.name, kind: b.kind, rooms: Number(b.rooms ?? 0) }))} /> : null;
  if (blocks.length === 0) {
    return <div className="flex flex-col gap-5">{setup}<EmptyState title="No hostel blocks yet" body={canEdit ? "Add a block above, then add its rooms, to start tracking occupancy." : "Ask the principal or vice principal to set up the hostel blocks."} /></div>;
  }

  return (
    <div className="flex flex-col gap-5" style={tintStyle("hostel")}>
      {setup}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {blocks.map((b) => {
          const beds = Number(b.beds ?? 0);
          const occ = Number(b.occupied ?? 0);
          const avail = Math.max(0, beds - occ);
          const pct = beds > 0 ? Math.min(100, Math.round((occ / beds) * 100)) : 0;
          const complaints = Number(b.complaints ?? 0);
          return (
            <Link
              key={b.id}
              href={`/org/campus/hostel?v=residents&dept=${encodeURIComponent(b.name)}`}
              className="cos-card cos-lift group flex h-full flex-col gap-4 p-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="cos-chip h-11 w-11 shrink-0 rounded-[12px]">
                    <Building2 size={19} strokeWidth={2} />
                  </span>
                  <div>
                    <h3 className="font-lp-display text-[19px] font-semibold leading-tight text-[var(--m-ink)]">
                      Block {b.name}
                    </h3>
                    <p className="text-[12px] capitalize text-[var(--m-muted)]">{b.kind} hostel</p>
                  </div>
                </div>
                <Pill tone={b.kind === "girls" ? "info" : "neutral"}>{b.kind}</Pill>
              </div>

              <div className="grid grid-cols-3 divide-x divide-[var(--m-rule)] rounded-[12px] border border-[var(--m-rule)] bg-[#faf9f5] text-center">
                <div className="py-2.5">
                  <p className="cos-num text-[18px] leading-none text-[var(--m-ink)]">{b.rooms}</p>
                  <p className="mt-1 text-[10.5px] text-[var(--m-muted)]">Rooms</p>
                </div>
                <div className="py-2.5">
                  <p className="cos-num text-[18px] leading-none text-[var(--m-ink)]">{beds}</p>
                  <p className="mt-1 text-[10.5px] text-[var(--m-muted)]">Beds</p>
                </div>
                <div className="py-2.5">
                  <p className="cos-num text-[18px] leading-none text-[#4361ee]">{avail}</p>
                  <p className="mt-1 text-[10.5px] text-[var(--m-muted)]">Vacant</p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11.5px] font-medium text-[var(--m-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <BedDouble size={12.5} aria-hidden="true" /> Occupancy ({occ}/{beds})
                  </span>
                  <span className="cos-mono font-semibold text-[var(--m-ink)]">{pct}%</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--m-ground)]">
                  <div
                    className={`cos-bar h-full rounded-full ${pct >= 90 ? "bg-[#d97706]" : "bg-[#4361ee]"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <div className="mt-auto flex items-center justify-between border-t border-[var(--m-rule)] pt-3 text-[12px]">
                <span className={`inline-flex items-center gap-1 font-medium ${complaints > 0 ? "text-[#a14b07]" : "text-[var(--m-muted)]"}`}>
                  <MessageSquareWarning size={12.5} aria-hidden="true" />
                  {complaints} open
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--m-accent-ink)] group-hover:text-[var(--m-ink)]">
                  View residents <ArrowRight size={12.5} aria-hidden="true" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Quick interlink workflow cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Link href="/org/campus/hostel?v=requests" className="cos-card cos-lift p-5">
          <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">Admissions → Allotment</h3>
          <p className="mt-1 text-[12.5px] text-[var(--m-muted)]">Accept student hostel referrals from Admissions and assign Block, Floor & Room.</p>
        </Link>
        <Link href="/org/campus/hostel?v=fees" className="cos-card cos-lift p-5">
          <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">Finance → Fee dues & alerts</h3>
          <p className="mt-1 text-[12.5px] text-[var(--m-muted)]">Refer overdue hostel & mess fees to Hostel Admin and notify students automatically.</p>
        </Link>
        <Link href="/org/campus/hostel?v=menu" className="cos-card cos-lift p-5">
          <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">Mess menu & hostel timings</h3>
          <p className="mt-1 text-[12.5px] text-[var(--m-muted)]">Manage daily 7-day food menu, gate curfew, meal timings, and warden contacts.</p>
        </Link>
      </div>
    </div>
  );
}
