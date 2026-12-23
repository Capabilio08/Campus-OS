"use client";

import { useActionState, useState, useTransition } from "react";
import { CalendarPlus, Clock, Coffee, Plus, Trash2, X } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import {
  deleteExamAction,
  deletePeriodAction,
  savePeriodAction,
  saveTimetableSlotAction,
  scheduleExamAction,
} from "@/app/org/campus/academics/actions";

export interface PeriodItem {
  period: number;
  label: string;
  starts_at: string;
  ends_at: string;
  is_break: boolean;
}

export interface SimpleOpt { id: string; label: string }

/** Edit or add period timings and breaks (e.g. Short Break, Lunch Break) right inside Academics -> Timetable. */
export function PeriodTimingsEditor({ periods }: { periods: PeriodItem[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(savePeriodAction, {});
  const [deleting, startDel] = useTransition();

  return (
    <div className="cos-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">Period timings &amp; breaks</h3>
          <p className="text-[12px] text-[var(--m-muted)]">
            Adjust start/end times or insert lunch and short breaks in the college schedule.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--m-rule)] bg-[#fff] px-4 py-1.5 text-[12.5px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]"
        >
          {open ? <X size={14} /> : <Clock size={14} />}
          {open ? "Close" : "Edit timings & breaks"}
        </button>
      </div>

      {open && (
        <div className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="flex flex-wrap gap-2">
            {periods.map((p) => (
              <span
                key={p.period}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[12px] ${
                  p.is_break ? "border-[#f5d8aa] bg-[#fef4e6] text-[#a14b07]" : "border-[var(--m-rule)] bg-[#faf9f5] text-[var(--m-ink)]"
                }`}
              >
                {p.is_break && <Coffee size={12} aria-hidden="true" />}
                <strong>#{p.period} {p.label}</strong>
                <span className="cos-mono text-[11px]">{p.starts_at}–{p.ends_at}</span>
                <button
                  type="button"
                  disabled={deleting}
                  aria-label={`Remove ${p.label}`}
                  onClick={() => startDel(async () => { await deletePeriodAction(p.period); })}
                  className="text-[var(--m-muted)] hover:text-[#b42318]"
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>

          <form action={action} className="grid gap-3 rounded-xl border border-[var(--m-rule)] bg-[#faf9f5] p-4 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Slot no. (1-12) *">
              <input name="period" type="number" min={1} max={12} defaultValue={Math.min(12, periods.length + 1)} required className="o-input" />
            </Field>
            <Field label="Label *">
              <input name="label" required placeholder="Period 1 / Lunch Break" className="o-input" />
            </Field>
            <Field label="Starts at *">
              <input name="startsAt" type="time" required defaultValue="09:00" className="o-input" />
            </Field>
            <Field label="Ends at *">
              <input name="endsAt" type="time" required defaultValue="09:50" className="o-input" />
            </Field>
            <label className="flex items-center gap-2 pt-6 text-[13px] font-semibold text-[var(--m-ink)]">
              <input type="checkbox" name="isBreak" className="h-4 w-4 accent-[#4361ee]" />
              Mark as Break / Lunch
            </label>
            <div className="sm:col-span-2 lg:col-span-5"><FormMessage state={state} /></div>
            <div><SubmitButton pending={pending}>Save timing / break</SubmitButton></div>
          </form>
        </div>
      )}
    </div>
  );
}

/** Add or update a class timetable slot (section + weekday + period + course + teacher + room). */
export function AddTimetableSlotPanel({
  sections,
  courses,
  teachers,
  periods,
  defaultSectionId,
}: {
  sections: SimpleOpt[];
  courses: SimpleOpt[];
  teachers: SimpleOpt[];
  periods: PeriodItem[];
  defaultSectionId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(saveTimetableSlotAction, {});

  return (
    <div className="cos-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">Set class timetable slot</h3>
          <p className="text-[12px] text-[var(--m-muted)]">Assign a subject, teacher, and classroom to any period in the selected class.</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-1.5 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]"
        >
          {open ? <X size={14} /> : <Plus size={14} />}
          {open ? "Close" : "Add / update slot"}
        </button>
      </div>

      {open && (
        <form action={action} className="mt-4 flex flex-col gap-3 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Class / Section *">
              <select name="sectionId" defaultValue={defaultSectionId ?? ""} required className="o-input">
                <option value="" disabled>Choose class…</option>
                {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </Field>
            <Field label="Weekday *">
              <select name="weekday" defaultValue="1" className="o-input">
                {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => (
                  <option key={d} value={String(i + 1)}>{d}</option>
                ))}
              </select>
            </Field>
            <Field label="Period *">
              <select name="period" defaultValue={String(periods.find((p) => !p.is_break)?.period ?? 1)} className="o-input">
                {periods.filter((p) => !p.is_break).map((p) => (
                  <option key={p.period} value={String(p.period)}>
                    {p.label} ({p.starts_at}–{p.ends_at})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Course *">
              <select name="courseId" defaultValue="" required className="o-input">
                <option value="" disabled>Choose course…</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </Field>
            <Field label="Teacher *">
              <select name="facultyUserId" defaultValue="" required className="o-input">
                <option value="" disabled>Choose faculty…</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="Room / Lab">
              <input name="room" placeholder="R-104 / CSE Lab 2" className="o-input" />
            </Field>
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Save slot</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

/** Schedule an exam or lab practical and notify the assigned invigilator in their profile. */
export function ScheduleExamPanel({
  programs,
  courses,
  sections,
  staff,
}: {
  programs: SimpleOpt[];
  courses: SimpleOpt[];
  sections: SimpleOpt[];
  staff: SimpleOpt[];
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(scheduleExamAction, {});

  return (
    <div className="cos-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">Schedule exam or lab &amp; assign invigilator</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--m-muted)]">
            Assigned staff members automatically receive an invigilation duty notification in their profile.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] hover:bg-[var(--m-accent)]"
        >
          {open ? <X size={14} /> : <CalendarPlus size={14} />}
          {open ? "Close" : "Schedule exam"}
        </button>
      </div>

      {open && (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t border-[var(--m-rule)] pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Exam type *">
              <select name="examType" defaultValue="mid_1" className="o-input">
                <option value="mid_1">Mid-Term 1</option>
                <option value="mid_2">Mid-Term 2</option>
                <option value="lab_internal">Lab Internal</option>
                <option value="lab_external">Lab External</option>
                <option value="semester_final">Semester Final</option>
                <option value="quiz">Quiz / Viva</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <Field label="Programme *">
              <select name="programId" required defaultValue="" className="o-input">
                <option value="" disabled>Choose programme…</option>
                {programs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </Field>
            <Field label="Course / Subject *">
              <select name="courseId" required defaultValue="" className="o-input">
                <option value="" disabled>Choose course…</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </Field>
            <Field label="Semester *">
              <select name="semester" defaultValue="1" className="o-input">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={String(s)}>Semester {s}</option>)}
              </select>
            </Field>
            <Field label="Section (optional)">
              <select name="sectionId" defaultValue="" className="o-input">
                <option value="">All sections</option>
                {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </Field>
            <Field label="Exam date *">
              <input name="examOn" type="date" required className="o-input" />
            </Field>
            <Field label="Session *">
              <select name="session" defaultValue="FN" className="o-input">
                <option value="FN">Forenoon (FN)</option>
                <option value="AN">Afternoon (AN)</option>
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Start time"><input name="startsAt" type="time" defaultValue="09:30" className="o-input" /></Field>
              <Field label="End time"><input name="endsAt" type="time" defaultValue="12:30" className="o-input" /></Field>
            </div>
            <Field label="Exam hall / Lab *">
              <input name="room" required placeholder="Hall 2 / CSE Lab 1" className="o-input" />
            </Field>
            <Field label="Assign invigilator (notifies staff)" wide>
              <select name="invigilatorUserId" defaultValue="" className="o-input">
                <option value="">Assign later…</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </Field>
            <Field label="Instructions / remarks" wide>
              <input name="notes" placeholder="Bring calculators / ID card mandatory" className="o-input" />
            </Field>
          </div>
          <FormMessage state={state} />
          <div><SubmitButton pending={pending}>Save exam &amp; notify invigilator</SubmitButton></div>
        </form>
      )}
    </div>
  );
}

export function DeleteExamButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label="Delete exam"
      onClick={() => start(async () => { await deleteExamAction(id); })}
      className="rounded-lg p-1.5 text-[var(--m-muted)] hover:bg-[#fdeeee] hover:text-[#b42318] disabled:opacity-50"
    >
      <Trash2 size={14} aria-hidden="true" />
    </button>
  );
}
