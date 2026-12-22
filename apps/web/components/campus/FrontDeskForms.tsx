"use client";

import { useActionState, useRef, useState } from "react";
import { CheckCircle2, MessageSquareText, Phone, QrCode, Search, Send, X } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import type { GuardianInfo } from "@/app/api/campus/students/guardians/route";
import {
  issueDigitalGatePassAction,
  scheduleEnhancedPtmAction,
  sendEnhancedInboxAction,
} from "@/app/org/campus/front-desk/actions";

interface PersonHit {
  id: string;
  name: string;
  sub: string;
}

/** Reusable student/staff picker with callback on selection (for parent auto-fill & specific staff messaging). */
function InlinePicker({
  kind,
  name,
  label,
  placeholder,
  required,
  onPick,
  onClear,
}: {
  kind: "student" | "staff";
  name: string;
  label: string;
  placeholder: string;
  required?: boolean;
  onPick?: (hit: PersonHit) => void;
  onClear?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<PersonHit | null>(null);
  const [results, setResults] = useState<PersonHit[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleChange = (val: string) => {
    setQuery(val);
    setPicked(null);
    onClear?.();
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
        const res = await fetch(`/api/campus/people?kind=${kind}&q=${encodeURIComponent(trimmed)}`);
        const json = (await res.json()) as { results?: PersonHit[] };
        setResults(json.results ?? []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);
  };

  return (
    <div className="relative flex flex-col gap-1.5">
      <span className="font-lp-body text-[13px] font-bold text-app-charcoal">{label}</span>
      <input type="hidden" name={name} value={picked?.id ?? ""} required={required} />
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--m-muted)]" aria-hidden="true" />
        <input
          type="text"
          value={picked ? picked.name : query}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          placeholder={placeholder}
          autoComplete="off"
          className="o-input !pl-9 !pr-9"
        />
        {(picked || query) && (
          <button
            type="button"
            onClick={() => {
              setPicked(null);
              setQuery("");
              setResults([]);
              setOpen(false);
              onClear?.();
            }}
            aria-label={`Clear ${label}`}
            className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-[var(--m-muted)] hover:bg-[var(--m-ground)]"
          >
            <X size={14} />
          </button>
        )}
      </div>
      {picked && <span className="text-[11.5px] font-medium text-[#0c1020]">{picked.sub}</span>}
      {open && !picked && (
        <div className="absolute left-0 right-0 top-[68px] z-30 max-h-60 overflow-y-auto rounded-xl border border-[var(--m-rule)] bg-[#fff] p-1.5 shadow-[0_14px_30px_-10px_rgba(13,27,30,0.22)]">
          {loading ? (
            <p className="px-3 py-2 text-[12.5px] text-[var(--m-muted)]">Searching…</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-2 text-[12.5px] text-[var(--m-muted)]">No match for &ldquo;{query.trim()}&rdquo;</p>
          ) : (
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setPicked(r);
                  setQuery(r.name);
                  setOpen(false);
                  setResults([]);
                  onPick?.(r);
                }}
                className="flex w-full flex-col rounded-lg px-3 py-2 text-left hover:bg-[#eef1fb]"
              >
                <span className="text-[13.5px] font-semibold text-[var(--m-ink)]">{r.name}</span>
                <span className="truncate text-[11.5px] text-[var(--m-muted)]">{r.sub}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ===================================================================== PTM Schedule Form (Auto-fills parent + phone + SMS preview)
export function PtmScheduleForm({ departments }: { departments: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [guardians, setGuardians] = useState<GuardianInfo[]>([]);
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [deptId, setDeptId] = useState("");
  const [loadingG, setLoadingG] = useState(false);
  const [studentName, setStudentName] = useState("");
  const [state, action, pending] = useActionState<FormState, FormData>(scheduleEnhancedPtmAction, {});

  const handlePickStudent = async (hit: PersonHit) => {
    setStudentName(hit.name);
    setLoadingG(true);
    try {
      const res = await fetch(`/api/campus/students/guardians?studentId=${encodeURIComponent(hit.id)}`);
      const json = (await res.json()) as {
        student?: { departmentId?: string | null };
        guardians?: GuardianInfo[];
      };
      const list = json.guardians ?? [];
      setGuardians(list);
      if (json.student?.departmentId) setDeptId(json.student.departmentId);
      const best = list.find((g) => g.phone) ?? list[0];
      if (best) {
        setParentName(best.name);
        setParentPhone(best.phone ?? "");
      }
    } catch {
      setGuardians([]);
    } finally {
      setLoadingG(false);
    }
  };

  const clearStudent = () => {
    setStudentName("");
    setGuardians([]);
    setParentName("");
    setParentPhone("");
  };

  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">Schedule parent-teacher meeting</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
            Selecting a student automatically fills their parent&apos;s name, mobile number, and prepares the SMS text alert.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]"
        >
          {open ? <X size={14} /> : <MessageSquareText size={14} />}
          {open ? "Close" : "Schedule PTM"}
        </button>
      </div>

      {open && (
        <form action={action} className="mt-5 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <InlinePicker
                kind="student"
                name="studentId"
                label="Student (auto-fills parent details)"
                placeholder="Type student name, roll number, or admission number…"
                onPick={handlePickStudent}
                onClear={clearStudent}
              />
            </div>

            {guardians.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                <span className="text-[11.5px] font-semibold text-[var(--m-muted)]">Select parent:</span>
                {guardians.map((g, idx) => (
                  <button
                    key={`${g.relation}-${idx}`}
                    type="button"
                    onClick={() => {
                      setParentName(g.name);
                      setParentPhone(g.phone ?? "");
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors ${
                      parentName === g.name
                        ? "border-[#4361ee] bg-[#eef1fb] text-[#0c1020]"
                        : "border-[var(--m-rule)] bg-[#fff] text-[var(--m-muted)] hover:border-[var(--m-accent)]"
                    }`}
                  >
                    <span className="capitalize">{g.relation}:</span> {g.name}
                    {g.phone && <span className="cos-mono text-[10.5px]">({g.phone})</span>}
                  </button>
                ))}
              </div>
            )}

            <Field label="Parent / guardian name" hint={loadingG ? "Loading guardian details…" : undefined}>
              <input name="parentName" value={parentName} onChange={(e) => setParentName(e.target.value)} placeholder="Auto-filled on student selection" className="o-input" />
            </Field>
            <Field label="Parent mobile number (receives SMS)" hint="Auto-filled from student record">
              <input name="parentPhone" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} inputMode="tel" placeholder="9876543210" className="o-input" />
            </Field>
            <Field label="Department">
              <select name="departmentId" value={deptId} onChange={(e) => setDeptId(e.target.value)} className="o-input">
                <option value="">All departments</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date">
                <input name="scheduledOn" type="date" className="o-input" />
              </Field>
              <Field label="Time slot">
                <input name="slotTime" placeholder="10:30 AM" className="o-input" />
              </Field>
            </div>
            <Field label="Agenda / remarks" wide>
              <textarea name="agenda" rows={2} placeholder="Attendance discussion, semester progress, etc." className="o-input" />
            </Field>
          </div>

          {parentPhone && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#cfd6f7] bg-[#eef1fb] px-4 py-3 text-[12.5px] text-[#0c1020]">
              <Phone size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>
                <strong>SMS alert ready</strong> for <strong>{parentName || "Parent"}</strong> ({parentPhone}) regarding <strong>{studentName || "student"}</strong>. Logged automatically in Front Desk SMS log (connect Twilio/MSG91 in Integrations for live carrier delivery).
              </p>
            </div>
          )}

          <FormMessage state={state} />
          <div className="flex items-center gap-2">
            <SubmitButton pending={pending}>Save meeting &amp; queue SMS</SubmitButton>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full px-4 py-2 text-[13px] font-medium text-[var(--m-muted)] hover:bg-[var(--m-ground)]">Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

// ===================================================================== Messaging Inbox Compose Form (Dropdown TO + Specific Staff Picker)
export function InboxComposeForm() {
  const [open, setOpen] = useState(false);
  const [recipientType, setRecipientType] = useState("All HODs");
  const [state, action, pending] = useActionState<FormState, FormData>(sendEnhancedInboxAction, {});

  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">Send message</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
            Choose a role group (Faculty, HODs, Admins, Staff, Students, Parents) or message a specific staff member directly.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]"
        >
          {open ? <X size={14} /> : <Send size={14} />}
          {open ? "Close" : "Compose"}
        </button>
      </div>

      {open && (
        <form action={action} className="mt-5 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From *">
              <input name="senderName" defaultValue="Principal Office" required className="o-input" />
            </Field>
            <Field label="To *">
              <select
                name="recipientType"
                value={recipientType}
                onChange={(e) => setRecipientType(e.target.value)}
                required
                className="o-input"
              >
                <option value="All Faculty">All Faculty</option>
                <option value="All HODs">All HODs</option>
                <option value="All Admins">All Admins (Principal / VP / Leadership)</option>
                <option value="All Non-teaching Staff">All Non-teaching Staff</option>
                <option value="All Students">All Students</option>
                <option value="All Parents">All Parents</option>
                <option value="specific_staff">Specific staff member…</option>
              </select>
            </Field>

            {recipientType === "specific_staff" && (
              <div className="sm:col-span-2">
                <InlinePicker
                  kind="staff"
                  name="recipientStaffId"
                  label="Select staff member *"
                  placeholder="Search faculty, HOD, admin, or staff name / employee ID…"
                  required
                />
              </div>
            )}

            <Field label="Subject *" wide>
              <input name="subject" required placeholder="Faculty meeting notice / Urgent update" className="o-input" />
            </Field>
            <Field label="Message *" wide>
              <textarea name="body" rows={3} required placeholder="Write your message…" className="o-input" />
            </Field>
          </div>
          <FormMessage state={state} />
          <div className="flex items-center gap-2">
            <SubmitButton pending={pending}>Send message</SubmitButton>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full px-4 py-2 text-[13px] font-medium text-[var(--m-muted)] hover:bg-[var(--m-ground)]">Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

// ===================================================================== Digital QR Gate Pass Form
export function DigitalGatePassForm() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"student" | "staff" | "vendor" | "visitor">("student");
  const [personName, setPersonName] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [state, action, pending] = useActionState<FormState, FormData>(issueDigitalGatePassAction, {});

  const handleStudentPick = async (hit: PersonHit) => {
    setPersonName(hit.name);
    try {
      const res = await fetch(`/api/campus/students/guardians?studentId=${encodeURIComponent(hit.id)}`);
      const json = (await res.json()) as { guardians?: GuardianInfo[] };
      const best = (json.guardians ?? []).find((g) => g.phone);
      setParentPhone(best?.phone ?? "");
    } catch {
      setParentPhone("");
    }
  };

  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">Issue digital QR gate pass</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
            Generates a unique scannable QR pass sent to the student&apos;s portal and verified at the Security gate.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]"
        >
          {open ? <X size={14} /> : <QrCode size={14} />}
          {open ? "Close" : "Issue QR pass"}
        </button>
      </div>

      {open && (
        <form action={action} className="mt-5 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pass holder type *">
              <select
                name="kind"
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as "student" | "staff" | "vendor" | "visitor");
                  setPersonName("");
                  setParentPhone("");
                }}
                className="o-input"
              >
                <option value="student">Student</option>
                <option value="staff">Staff / Faculty</option>
                <option value="visitor">Visitor / Parent</option>
                <option value="vendor">Vendor</option>
              </select>
            </Field>
            <Field label="Valid for (hours)">
              <select name="validHours" defaultValue="4" className="o-input">
                <option value="2">2 hours</option>
                <option value="4">4 hours</option>
                <option value="8">Full day (8 hours)</option>
                <option value="24">24 hours</option>
                <option value="48">48 hours</option>
              </select>
            </Field>

            {kind === "student" && (
              <div className="sm:col-span-2">
                <InlinePicker
                  kind="student"
                  name="studentId"
                  label="Select student (auto-fills name & parent mobile)"
                  placeholder="Type student name, roll number, or admission number…"
                  onPick={handleStudentPick}
                  onClear={() => { setPersonName(""); setParentPhone(""); }}
                />
              </div>
            )}

            {kind === "staff" && (
              <div className="sm:col-span-2">
                <InlinePicker
                  kind="staff"
                  name="staffId"
                  label="Select staff member"
                  placeholder="Search faculty, HOD, or staff name…"
                  onPick={(hit) => setPersonName(hit.name)}
                  onClear={() => setPersonName("")}
                />
              </div>
            )}

            <Field label="Holder name *">
              <input name="personName" value={personName} onChange={(e) => setPersonName(e.target.value)} required placeholder="Full name" className="o-input" />
            </Field>
            <Field label="Period / timing out" hint="e.g. Present Period 1, exiting before Period 2">
              <input name="exitPeriod" placeholder="After Period 1 · 10:15 AM" className="o-input" />
            </Field>

            {kind === "student" && (
              <>
                <Field label="Parent mobile (for SMS alert)" hint="Auto-filled from student record">
                  <input name="parentPhone" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} inputMode="tel" placeholder="9876543210" className="o-input" />
                </Field>
                <Field label="Attendance note" hint="Recorded in student's profile when scanned out">
                  <input name="attendanceNote" placeholder="e.g. Present P1, absent P2 onward (permission)" className="o-input" />
                </Field>
              </>
            )}

            <Field label="Reason for leaving *" wide>
              <input name="reason" required placeholder="Medical appointment / Family emergency / Official duty" className="o-input" />
            </Field>
          </div>

          {kind === "student" && parentPhone && (
            <div className="flex items-center gap-2 rounded-xl border border-[#cfd6f7] bg-[#eef1fb] px-4 py-2.5 text-[12.5px] text-[#0c1020]">
              <CheckCircle2 size={15} className="shrink-0" aria-hidden="true" />
              Parent mobile <strong>{parentPhone}</strong> will receive a gate pass SMS alert log upon issue.
            </div>
          )}

          <FormMessage state={state} />
          <div className="flex items-center gap-2">
            <SubmitButton pending={pending}>Generate digital QR pass</SubmitButton>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full px-4 py-2 text-[13px] font-medium text-[var(--m-muted)] hover:bg-[var(--m-ground)]">Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
