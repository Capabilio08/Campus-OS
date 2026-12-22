"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, Plus, UserCheck, X, XCircle } from "lucide-react";
import { Field, FormMessage, PersonPicker, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import {
  createVisitAction,
  recordSelectionAction,
  updateApplicationStatusAction,
  updateDriveStatusAction,
} from "@/app/org/campus/placements/actions";

export interface DriveOption {
  id: string;
  company: string;
  role: string;
  pkg: string | null;
}

/** Matches the exact "Record a company visit" form structure for Training & Placement Officers. */
export function RecordVisitPanel() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(createVisitAction, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
    }
  }, [state.ok]);

  return (
    <div className="cos-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h2 className="font-lp-display text-[15.5px] font-semibold text-[var(--m-ink)]">
            Record a company visit
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
            Companies come to your campus to hire. Record each confirmed visit, manage department-wise registrations, and prepare the selected candidates register.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--m-rule)] bg-[#fff] px-4 py-2 text-[12.5px] font-semibold text-[var(--m-ink)] shadow-[0_1px_2px_rgba(13,27,30,0.04)] transition-colors hover:border-[var(--m-accent)] hover:bg-[var(--m-ink)] hover:text-[#fff]"
        >
          {open ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          {open ? "Close" : "New visit"}
        </button>
      </div>

      {open && (
        <form
          ref={formRef}
          action={action}
          className="flex flex-col gap-5 border-t border-[var(--m-rule)] bg-[#faf9f5] p-5 sm:p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company *">
              <input name="company" required placeholder="Infosys" className="o-input" />
            </Field>
            <Field label="Role(s) they are hiring for *">
              <input name="role" required placeholder="Systems Engineer, Analyst" className="o-input" />
            </Field>

            <Field label="Company website (students read about the company before registering)">
              <input name="companyWebsite" placeholder="infosys.com" className="o-input" />
            </Field>
            <Field label="Type *">
              <select name="visitType" defaultValue="job" required className="o-input">
                <option value="job">Full-time job</option>
                <option value="internship">Internship</option>
                <option value="competition">Competition</option>
                <option value="referral">Referral</option>
              </select>
            </Field>

            <Field label="Visit date">
              <input name="driveOn" type="date" className="o-input" />
            </Field>
            <Field label="Registration closes">
              <input name="registrationCloses" type="date" className="o-input" />
            </Field>

            <Field label="Package (as shared by the company)">
              <input name="packageText" placeholder="₹4.5–8 LPA" className="o-input" />
            </Field>
            <Field label="Where (campus or online)">
              <input name="venue" placeholder="Seminar Hall A" className="o-input" />
            </Field>

            <Field label="Open to branches (comma-separated; blank = all)">
              <input name="eligibleBranches" placeholder="CSE, ECE, IT" className="o-input" />
            </Field>
            <Field label="Skills they look for (comma-separated)">
              <input name="skills" placeholder="SQL, React, Python" className="o-input" />
            </Field>

            <Field label="Status *">
              <select name="status" defaultValue="registration_open" required className="o-input">
                <option value="registration_open">Registration open</option>
                <option value="planned">Planned (not open yet)</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </Field>
            <Field label="Minimum CGPA (optional)">
              <input name="minCgpa" type="number" min={0} max={10} step="0.1" placeholder="6.0" className="o-input tabular-nums" />
            </Field>

            <Field label="Eligibility and selection process" wide>
              <textarea
                name="eligibility"
                rows={3}
                placeholder="60%+ throughout, no active backlogs. Aptitude → Technical → HR."
                className="o-input resize-y"
              />
            </Field>
          </div>

          <FormMessage state={state} />
          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton pending={pending}>Save company visit</SubmitButton>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full border border-[var(--m-rule)] bg-[#fff] px-4 py-2 text-[12.5px] font-semibold text-[var(--m-muted)] hover:border-[var(--m-soft)] hover:text-[var(--m-ink)]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Lets the TPO directly add or mark a student as selected for a specific drive. */
export function RecordSelectionPanel({ drives }: { drives: DriveOption[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(recordSelectionAction, {});

  return (
    <div className="cos-card">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-[15px] px-5 py-3.5">
        <div>
          <h2 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">
            Prepare selected candidates list
          </h2>
          <p className="text-[12.5px] text-[var(--m-muted)]">
            Search by student name, roll number, admission number, or email to mark them selected. Their Campus OS profile updates automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] transition-colors hover:bg-[var(--m-accent)]"
        >
          {open ? <X size={14} aria-hidden="true" /> : <UserCheck size={14} aria-hidden="true" />}
          {open ? "Close" : "Add selected student"}
        </button>
      </div>

      {open && (
        <form
          action={action}
          className="flex flex-col gap-4 rounded-b-[15px] border-t border-[var(--m-rule)] bg-[#faf9f5] p-5"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Company drive *">
              <select name="driveId" required defaultValue="" className="o-input">
                <option value="" disabled>
                  Select company & role
                </option>
                {drives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.company} — {d.role}
                    {d.pkg ? ` (${d.pkg})` : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Candidate outcome *">
              <select name="status" defaultValue="offered" className="o-input">
                <option value="offered">Selected / Offer released</option>
                <option value="shortlisted">Shortlisted</option>
              </select>
            </Field>
          </div>
          <PersonPicker kind="student" name="studentId" label="Student *" required />
          <FormMessage state={state} />
          <div>
            <SubmitButton pending={pending}>Save to placement list</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}

/** One-click TPO status buttons on student registration and selected candidate cards.
 *  When a student is already Selected (offered), destructive status changes stay behind an explicit "Edit status" toggle so cards never show contradictory Selected + Not selected pills. */
export function ApplicationStatusButtons({
  applicationId,
  current,
}: {
  applicationId: string;
  current: string;
}) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const setStatus = (next: "applied" | "shortlisted" | "offered" | "rejected") => {
    setErr(null);
    start(async () => {
      const res = await updateApplicationStatusAction(applicationId, next);
      if (res.error) setErr(res.error);
      else setEditing(false);
    });
  };

  if (current === "offered" && !editing) {
    return (
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#0c1020]">
          <CheckCircle2 size={13} aria-hidden="true" />
          Offer recorded
        </span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--m-muted)] underline decoration-[var(--m-soft)] underline-offset-2 transition-colors hover:text-[var(--m-ink)]"
        >
          Edit status
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {current !== "shortlisted" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus("shortlisted")}
            className="rounded-lg border border-[var(--m-rule)] bg-[#fff] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--m-ink)] transition-colors hover:border-[#4361ee] hover:bg-[#e8f0f6] hover:text-[#4361ee] disabled:opacity-50"
          >
            {current === "offered" ? "Move to shortlisted" : "Shortlist"}
          </button>
        )}
        {current !== "offered" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus("offered")}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--m-ink)] px-2.5 py-1 text-[11.5px] font-semibold text-[#fff] transition-colors hover:bg-[var(--m-accent)] disabled:opacity-50"
          >
            <CheckCircle2 size={12} aria-hidden="true" />
            Mark selected
          </button>
        )}
        {current !== "rejected" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus("rejected")}
            className="inline-flex items-center gap-1 rounded-lg border border-[#f4c7c4] bg-[#fff] px-2.5 py-1 text-[11.5px] font-semibold text-[#b42318] transition-colors hover:bg-[#fdeeee] disabled:opacity-50"
          >
            <XCircle size={12} aria-hidden="true" />
            {current === "offered" ? "Withdraw offer" : "Not selected"}
          </button>
        )}
        {current === "rejected" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus("applied")}
            className="rounded-lg border border-[var(--m-rule)] bg-[#fff] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--m-muted)] hover:border-[var(--m-ink)] hover:text-[var(--m-ink)] disabled:opacity-50"
          >
            Restore
          </button>
        )}
        {current === "offered" && editing && (
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="px-2 py-1 text-[11px] font-semibold text-[var(--m-muted)] hover:text-[var(--m-ink)]"
          >
            Cancel
          </button>
        )}
      </div>
      {err && <p className="text-[11px] font-semibold text-[#b42318]">{err}</p>}
    </div>
  );
}

/** Quick status transitions on a company visit card. */
export function DriveStatusButtons({
  driveId,
  current,
}: {
  driveId: string;
  current: string;
}) {
  const [pending, start] = useTransition();
  const move = (next: "planned" | "registration_open" | "ongoing" | "completed" | "cancelled") => {
    start(async () => {
      await updateDriveStatusAction(driveId, next);
    });
  };

  if (current === "completed" || current === "cancelled") return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {current === "planned" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => move("registration_open")}
          className="rounded-lg border border-[var(--m-accent)]/35 bg-[var(--m-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--m-accent-ink)] hover:bg-[var(--m-accent)] hover:text-[#fff] disabled:opacity-50"
        >
          Open registration
        </button>
      )}
      {current === "registration_open" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => move("ongoing")}
          className="rounded-lg border border-[var(--m-rule)] bg-[#fff] px-2.5 py-1 text-[11px] font-semibold text-[var(--m-ink)] hover:border-[#4361ee] hover:text-[#4361ee] disabled:opacity-50"
        >
          Start drive
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => move("completed")}
        className="rounded-lg border border-[var(--m-rule)] bg-[#fff] px-2.5 py-1 text-[11px] font-semibold text-[var(--m-muted)] hover:border-[var(--m-ink)] hover:text-[var(--m-ink)] disabled:opacity-50"
      >
        Mark completed
      </button>
    </div>
  );
}
