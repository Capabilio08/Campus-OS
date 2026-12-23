"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  DoorClosed,
  Layers,
  Mail,
  Phone,
  Search,
  Utensils,
} from "lucide-react";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";
import { Field, FormMessage, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import {
  approveHostelRequestAction,
  referAndNotifyFeeAction,
  rejectHostelRequestAction,
  resolveHostelComplaintAction,
  saveHostelTimingsAction,
  saveMessMenuAction,
} from "@/app/org/campus/hostel/actions";

export interface ResidentCardItem {
  id: string;
  fullName: string;
  rollNo: string | null;
  programme: string | null;
  block: string;
  blockKind: string | null;
  floor: number | null;
  roomNo: string;
  phone: string | null;
  email: string | null;
  parentPhone: string | null;
  entryDate: string | null;
  feeDue: number;
}

export interface FeeDueCardItem {
  id: string;
  studentId: string;
  fullName: string;
  rollNo: string | null;
  block: string | null;
  roomNo: string | null;
  feeType: string;
  amountDue: number;
  amountPaid: number;
  pending: number;
  dueOn: string | null;
  referred: boolean;
}

export interface HostelTimingsData {
  morningOpen: string;
  curfewTime: string;
  breakfastTime: string;
  lunchTime: string;
  snacksTime: string;
  dinnerTime: string;
  visitorHours: string;
  wardenName: string;
  wardenPhone: string;
}

const inr = (v: number) => `₹${v.toLocaleString("en-IN")}`;
const fmt = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};
const initials = (s: string) =>
  s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "•";

// ------------------------------------------------------------ Resident Cards
export function ResidentCardGrid({
  rows,
  blocks,
  initialBlock = "",
}: {
  rows: ResidentCardItem[];
  blocks: string[];
  initialBlock?: string;
}) {
  const [q, setQ] = useState("");
  const [block, setBlock] = useState(initialBlock);
  const [floor, setFloor] = useState("");
  const [visible, setVisible] = useState(48);

  const floors = useMemo(
    () =>
      [...new Set(rows.map((r) => r.floor).filter((f): f is number => f !== null))].sort(
        (a, b) => a - b
      ),
    [rows]
  );

  const needle = q.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (block && r.block !== block) return false;
        if (floor && String(r.floor ?? "") !== floor) return false;
        if (!needle) return true;
        return (
          r.fullName.toLowerCase().includes(needle) ||
          (r.rollNo ?? "").toLowerCase().includes(needle) ||
          r.roomNo.toLowerCase().includes(needle) ||
          r.block.toLowerCase().includes(needle) ||
          (r.phone ?? "").toLowerCase().includes(needle) ||
          (r.email ?? "").toLowerCase().includes(needle) ||
          (r.programme ?? "").toLowerCase().includes(needle)
        );
      }),
    [rows, block, floor, needle]
  );

  return (
    <div className="flex flex-col gap-5" style={tintStyle("hostel")}>
      <div className="cos-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <label className="relative min-w-[220px] max-w-sm flex-1">
            <span className="sr-only">Search residents</span>
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--m-off)]" aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={(e) => { setQ(e.target.value); setVisible(48); }}
              placeholder="Search name, room, roll no., phone…"
              className="o-input !w-full !rounded-[10px] !pl-9 !text-[13px]"
            />
          </label>
          <select
            value={block}
            aria-label="Filter block"
            onChange={(e) => { setBlock(e.target.value); setVisible(48); }}
            className="o-input !w-auto min-w-[140px] !rounded-[10px] !text-[13px]"
          >
            <option value="">All blocks</option>
            {blocks.map((b) => (
              <option key={b} value={b}>Block {b}</option>
            ))}
          </select>
          <select
            value={floor}
            aria-label="Filter floor"
            onChange={(e) => { setFloor(e.target.value); setVisible(48); }}
            className="o-input !w-auto min-w-[130px] !rounded-[10px] !text-[13px]"
          >
            <option value="">All floors</option>
            {floors.map((f) => (
              <option key={f} value={String(f)}>Floor {f}</option>
            ))}
          </select>
        </div>
        <p className="cos-mono text-[12px] font-medium text-[var(--m-muted)]" aria-live="polite">
          {filtered.length.toLocaleString("en-IN")} residents
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="cos-card border-dashed px-6 py-12 text-center text-[13.5px] text-[var(--m-muted)]">
          No hostel residents match your filter.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.slice(0, visible).map((r) => (
              <article key={r.id} className="cos-card cos-lift flex h-full flex-col gap-3.5 p-5">
                <div className="flex items-start gap-3">
                  <span className="cos-chip h-11 w-11 shrink-0 rounded-[12px] text-[13px] font-bold">
                    {initials(r.fullName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/org/campus/students/${r.id}`}
                      className="block truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]"
                    >
                      {r.fullName}
                    </Link>
                    <p className="cos-mono truncate text-[11px] text-[var(--m-muted)]">
                      {r.rollNo ?? "No roll no."}
                      {r.programme ? ` · ${r.programme}` : ""}
                    </p>
                  </div>
                  <Pill tone={r.feeDue > 0 ? "warn" : "ok"}>
                    {r.feeDue > 0 ? `${inr(r.feeDue)} due` : "Fees clear"}
                  </Pill>
                </div>

                {/* Block · Floor · Room Structured Badge Strip */}
                <div className="grid grid-cols-3 divide-x divide-[var(--m-rule)] rounded-[12px] border border-[var(--m-rule)] bg-[#faf9f5] text-center">
                  <div className="px-2 py-2.5">
                    <p className="flex items-center justify-center gap-1 text-[10.5px] text-[var(--m-muted)]">
                      <Building2 size={11} aria-hidden="true" /> Block
                    </p>
                    <p className="cos-num mt-0.5 text-[16px] text-[var(--m-ink)]">{r.block || "—"}</p>
                  </div>
                  <div className="px-2 py-2.5">
                    <p className="flex items-center justify-center gap-1 text-[10.5px] text-[var(--m-muted)]">
                      <Layers size={11} aria-hidden="true" /> Floor
                    </p>
                    <p className="cos-num mt-0.5 text-[16px] text-[var(--m-ink)]">{r.floor !== null ? r.floor : "—"}</p>
                  </div>
                  <div className="px-2 py-2.5">
                    <p className="flex items-center justify-center gap-1 text-[10.5px] text-[var(--m-muted)]">
                      <DoorClosed size={11} aria-hidden="true" /> Room
                    </p>
                    <p className="cos-num mt-0.5 text-[16px] text-[var(--m-accent-ink)]">{r.roomNo || "—"}</p>
                  </div>
                </div>

                {/* Contact & Entry Details */}
                <div className="flex flex-col gap-1.5 text-[12px] text-[var(--m-muted)]">
                  {r.phone && (
                    <p className="flex items-center gap-1.5 truncate">
                      <Phone size={12.5} className="shrink-0 text-[var(--m-off)]" aria-hidden="true" />
                      <span className="cos-mono text-[var(--m-ink)]">{r.phone}</span>
                      {r.parentPhone && (
                        <span className="truncate text-[11px]">· Parent: {r.parentPhone}</span>
                      )}
                    </p>
                  )}
                  {r.email && (
                    <p className="flex items-center gap-1.5 truncate">
                      <Mail size={12.5} className="shrink-0 text-[var(--m-off)]" aria-hidden="true" />
                      <span className="truncate">{r.email}</span>
                    </p>
                  )}
                </div>

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--m-rule)] pt-3 text-[11.5px]">
                  <span className="cos-mono text-[var(--m-muted)]">
                    {r.entryDate ? `Entry ${fmt(r.entryDate)}` : r.blockKind ? `${r.blockKind} block` : "Active resident"}
                  </span>
                  <Link
                    href={`/org/campus/students/${r.id}`}
                    className="font-semibold text-[var(--m-accent-ink)] hover:text-[var(--m-ink)]"
                  >
                    Student profile →
                  </Link>
                </div>
              </article>
            ))}
          </div>

          {filtered.length > visible && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setVisible((v) => v + 48)}
                className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-5 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]"
              >
                Show 48 more ({filtered.length - visible} left)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Request Allotment Form
export function AllotRoomForm({
  requestId,
  blocks,
  defaultBlock,
}: {
  requestId: string;
  blocks: string[];
  defaultBlock?: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(approveHostelRequestAction, {});
  const [declining, startDecline] = useTransition();

  return (
    <form action={action} className="flex flex-col gap-3 rounded-[12px] border border-[var(--m-rule)] bg-[#faf9f5] p-3.5">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-[var(--m-muted)]">
          Block *
          <select name="block" defaultValue={defaultBlock ?? blocks[0] ?? ""} required className="o-input !py-1.5 !text-[12.5px]">
            {blocks.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-[var(--m-muted)]">
          Floor *
          <input name="floor" type="number" min={0} max={20} defaultValue={1} required className="o-input !py-1.5 !text-[12.5px]" />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-[var(--m-muted)]">
          Room *
          <input name="roomNo" placeholder="104" required className="o-input !py-1.5 !text-[12.5px]" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-[11px] font-semibold text-[var(--m-muted)]">
        Entry date
        <input name="entryDate" type="date" className="o-input !py-1.5 !text-[12.5px]" />
      </label>
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--m-ink)] px-3 py-1.5 text-[12px] font-semibold text-[#fff] hover:bg-[var(--m-accent)] disabled:opacity-50"
        >
          <CheckCircle2 size={13} aria-hidden="true" />
          {pending ? "Allotting…" : "Accept & allot room"}
        </button>
        <button
          type="button"
          disabled={declining}
          onClick={() => startDecline(async () => { await rejectHostelRequestAction(requestId); })}
          className="rounded-lg border border-[#f4c7c4] bg-[#fff] px-3 py-1.5 text-[12px] font-semibold text-[#b42318] hover:bg-[#fdeeee] disabled:opacity-50"
        >
          Decline
        </button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------ Fee Dues & Referral Cards
function ReferFeeButton({ feeLedgerId, already }: { feeLedgerId: string; already: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await referAndNotifyFeeAction(feeLedgerId);
            setMsg(res.ok ?? res.error ?? null);
          })
        }
        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] font-semibold transition-colors disabled:opacity-50 ${
          already
            ? "border border-[var(--m-accent)]/40 bg-[var(--m-accent-soft)] text-[var(--m-accent-ink)] hover:bg-[var(--m-accent)] hover:text-[#fff]"
            : "bg-[var(--m-ink)] text-[#fff] hover:bg-[var(--m-accent)]"
        }`}
      >
        <Bell size={12.5} aria-hidden="true" />
        {pending ? "Sending…" : already ? "Send reminder again" : "Refer & notify student"}
      </button>
      {msg && <span className="text-[11px] font-medium text-[#0c1020]">{msg}</span>}
    </div>
  );
}

export function FeeDueCardGrid({ rows, canEdit }: { rows: FeeDueCardItem[]; canEdit: boolean }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "hostel" | "mess">("all");
  const [visible, setVisible] = useState(36);

  const needle = q.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (kind !== "all" && r.feeType.toLowerCase() !== kind) return false;
        if (!needle) return true;
        return (
          r.fullName.toLowerCase().includes(needle) ||
          (r.rollNo ?? "").toLowerCase().includes(needle) ||
          (r.block ?? "").toLowerCase().includes(needle) ||
          (r.roomNo ?? "").toLowerCase().includes(needle)
        );
      }),
    [rows, kind, needle]
  );

  const totalPending = filtered.reduce((s, r) => s + r.pending, 0);

  return (
    <div className="flex flex-col gap-5" style={tintStyle("hostel")}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Unpaid entries</p>
          <p className="cos-num mt-1 text-[26px] text-[var(--m-ink)]">{filtered.length.toLocaleString("en-IN")}</p>
        </div>
        <div className="cos-kpi-panel p-4">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Pending amount</p>
          <p className="cos-num mt-1 text-[26px] text-[#a14b07]">{inr(totalPending)}</p>
        </div>
        <div className="cos-kpi-panel col-span-2 p-4 sm:col-span-1">
          <p className="text-[11.5px] font-semibold text-[var(--m-muted)]">Referred & notified</p>
          <p className="cos-num mt-1 text-[26px] text-[#4361ee]">{filtered.filter((r) => r.referred).length}</p>
        </div>
      </div>

      <div className="cos-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <label className="relative min-w-[220px] max-w-sm flex-1">
            <span className="sr-only">Search fee dues</span>
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--m-off)]" aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={(e) => { setQ(e.target.value); setVisible(36); }}
              placeholder="Search student, roll no., block or room…"
              className="o-input !w-full !rounded-[10px] !pl-9 !text-[13px]"
            />
          </label>
          <div className="flex gap-1.5">
            {(
              [
                ["all", "All"],
                ["hostel", "Hostel fee"],
                ["mess", "Mess fee"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => { setKind(k); setVisible(36); }}
                className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                  kind === k
                    ? "border-[var(--m-ink)] bg-[var(--m-ink)] text-[#fff]"
                    : "border-[var(--m-rule)] bg-[#fff] text-[var(--m-muted)] hover:border-[var(--m-accent)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="cos-card border-dashed px-6 py-12 text-center text-[13.5px] text-[var(--m-muted)]">
          No unpaid hostel or mess fees match this filter.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.slice(0, visible).map((r) => (
              <article key={r.id} className="cos-card flex h-full flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/org/campus/students/${r.studentId}`}
                      className="block truncate font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]"
                    >
                      {r.fullName}
                    </Link>
                    <p className="cos-mono truncate text-[11px] text-[var(--m-muted)]">
                      {r.rollNo ?? "No roll no."}
                      {r.block ? ` · Block ${r.block}` : ""}
                      {r.roomNo ? ` · Room ${r.roomNo}` : ""}
                    </p>
                  </div>
                  <Pill tone={r.referred ? "info" : "warn"}>
                    {r.referred ? "Notified" : `${r.feeType} due`}
                  </Pill>
                </div>

                <div className="grid grid-cols-3 divide-x divide-[var(--m-rule)] rounded-[10px] border border-[var(--m-rule)] bg-[#faf9f5] text-center">
                  <div className="py-2">
                    <p className="cos-num text-[14.5px] text-[var(--m-ink)]">{inr(r.amountDue)}</p>
                    <p className="text-[10px] text-[var(--m-muted)]">Billed</p>
                  </div>
                  <div className="py-2">
                    <p className="cos-num text-[14.5px] text-[#4361ee]">{inr(r.amountPaid)}</p>
                    <p className="text-[10px] text-[var(--m-muted)]">Paid</p>
                  </div>
                  <div className="py-2">
                    <p className="cos-num text-[14.5px] text-[#b42318]">{inr(r.pending)}</p>
                    <p className="text-[10px] text-[var(--m-muted)]">Pending</p>
                  </div>
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--m-rule)] pt-3">
                  <span className="cos-mono text-[11px] text-[var(--m-muted)]">
                    {r.dueOn ? `Due ${fmt(r.dueOn)}` : "Payment overdue"}
                  </span>
                  {canEdit && <ReferFeeButton feeLedgerId={r.id} already={r.referred} />}
                </div>
              </article>
            ))}
          </div>
          {filtered.length > visible && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setVisible((v) => v + 36)}
                className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-5 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]"
              >
                Show 36 more ({filtered.length - visible} left)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Timings & Mess Menu Editors
export function HostelTimingsEditor({ initial, canEdit }: { initial: HostelTimingsData; canEdit: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveHostelTimingsAction, {});
  const [editing, setEditing] = useState(false);

  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="cos-chip h-10 w-10 rounded-[11px]">
            <Clock size={18} />
          </span>
          <div>
            <h2 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">
              Hostel & mess timings
            </h2>
            <p className="text-[12.5px] text-[var(--m-muted)]">
              Gate curfew, daily meal schedule, visitor hours, and warden desk contact.
            </p>
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-4 py-1.5 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]"
          >
            {editing ? "Close editor" : "Edit timings"}
          </button>
        )}
      </div>

      {!editing ? (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Morning gate open", initial.morningOpen],
            ["Night curfew", initial.curfewTime],
            ["Breakfast", initial.breakfastTime],
            ["Lunch", initial.lunchTime],
            ["Evening snacks", initial.snacksTime],
            ["Dinner", initial.dinnerTime],
            ["Visitor hours", initial.visitorHours],
            ["Warden contact", [initial.wardenName, initial.wardenPhone].filter(Boolean).join(" · ") || "Not set"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-[11px] border border-[var(--m-rule)] bg-[#faf9f5] px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-[var(--m-muted)]">{k}</p>
              <p className="cos-mono mt-1 text-[12.5px] font-semibold text-[var(--m-ink)]">{v}</p>
            </div>
          ))}
        </div>
      ) : (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Morning open"><input name="morningOpen" defaultValue={initial.morningOpen} className="o-input" required /></Field>
            <Field label="Night curfew"><input name="curfewTime" defaultValue={initial.curfewTime} className="o-input" required /></Field>
            <Field label="Breakfast"><input name="breakfastTime" defaultValue={initial.breakfastTime} className="o-input" required /></Field>
            <Field label="Lunch"><input name="lunchTime" defaultValue={initial.lunchTime} className="o-input" required /></Field>
            <Field label="Evening snacks"><input name="snacksTime" defaultValue={initial.snacksTime} className="o-input" required /></Field>
            <Field label="Dinner"><input name="dinnerTime" defaultValue={initial.dinnerTime} className="o-input" required /></Field>
            <Field label="Visitor hours" wide><input name="visitorHours" defaultValue={initial.visitorHours} className="o-input" required /></Field>
            <Field label="Warden name"><input name="wardenName" defaultValue={initial.wardenName} placeholder="Dr. Hostel Warden" className="o-input" /></Field>
            <Field label="Warden phone"><input name="wardenPhone" defaultValue={initial.wardenPhone} placeholder="+91 98765 43210" className="o-input" /></Field>
          </div>
          <FormMessage state={state} />
          <div>
            <SubmitButton pending={pending}>Save timings</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}

export function MessMenuEditor() {
  const [state, action, pending] = useActionState<FormState, FormData>(saveMessMenuAction, {});
  const [open, setOpen] = useState(false);

  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="cos-chip h-10 w-10 rounded-[11px]">
            <Utensils size={18} />
          </span>
          <div>
            <h2 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">
              Update daily mess menu
            </h2>
            <p className="text-[12.5px] text-[var(--m-muted)]">
              Changes save directly to the live hostel mess menu for every day of the week.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]"
        >
          {open ? "Close" : "Update meal"}
        </button>
      </div>
      {open && (
        <form action={action} className="mt-4 flex flex-col gap-3 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Day">
              <select name="weekday" defaultValue="1" className="o-input">
                {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d, i) => (
                  <option key={d} value={String(i + 1)}>{d}</option>
                ))}
              </select>
            </Field>
            <Field label="Meal">
              <select name="meal" defaultValue="breakfast" className="o-input">
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="snacks">Snacks</option>
                <option value="dinner">Dinner</option>
              </select>
            </Field>
            <Field label="Food items">
              <input name="items" placeholder="Idli, sambar, coconut chutney" required className="o-input" />
            </Field>
          </div>
          <FormMessage state={state} />
          <div>
            <SubmitButton pending={pending}>Save menu item</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}

export function ResolveComplaintButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex w-fit self-start items-center gap-1.5 rounded-lg bg-[var(--m-ink)] px-3.5 py-1.5 text-[12px] font-semibold text-[#fff] transition-colors hover:bg-[var(--m-accent)]"
      >
        <CheckCircle2 size={12.5} aria-hidden="true" />
        Mark resolved
      </button>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2 pt-1">
      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional resolution note for student…"
        maxLength={400}
        className="o-input !py-1.5 !text-[12px]"
      />
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-[11.5px] font-medium text-[var(--m-muted)] hover:text-[var(--m-ink)]"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await resolveHostelComplaintAction(id, note);
              setOpen(false);
            })
          }
          className="inline-flex items-center gap-1 rounded-lg bg-[#4361ee] px-3 py-1.5 text-[11.5px] font-semibold text-[#fff] hover:opacity-90 disabled:opacity-50"
        >
          <CheckCircle2 size={12.5} aria-hidden="true" />
          {pending ? "Saving…" : "Confirm resolved"}
        </button>
      </div>
    </div>
  );
}
