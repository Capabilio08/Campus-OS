"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import { createCourseAction, createDepartmentAction } from "@/app/org/campus/academics/actions";

export interface DeptOption {
  id: string;
  name: string;
  code?: string;
}

export function AddDepartmentPanel() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(createDepartmentAction, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
    }
  }, [state.ok]);

  return (
    <div className="cos-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div>
          <h2 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">
            Academic departments
          </h2>
          <p className="text-[12.5px] text-[var(--m-muted)]">
            Add a new department and it appears immediately across Programmes, Courses, Faculty, and Finance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] transition-colors hover:bg-[var(--m-accent)] active:scale-[0.98]"
        >
          {open ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          {open ? "Close form" : "Add department"}
        </button>
      </div>

      {open && (
        <form
          ref={formRef}
          action={action}
          className="flex flex-col gap-4 border-t border-[var(--m-rule)] bg-[#faf9f5] p-5"
        >
          <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
            <Field label="Department code" hint="2–12 letters or digits">
              <input
                name="code"
                required
                minLength={2}
                maxLength={12}
                placeholder="e.g. AIML"
                className="o-input cos-mono uppercase"
                autoComplete="off"
              />
            </Field>
            <Field label="Department name" hint="Official full name used across records">
              <input
                name="name"
                required
                minLength={2}
                maxLength={160}
                placeholder="e.g. Artificial Intelligence and Machine Learning"
                className="o-input"
                autoComplete="off"
              />
            </Field>
          </div>
          <FormMessage state={state} />
          <div className="flex items-center gap-3">
            <SubmitButton pending={pending}>Save department</SubmitButton>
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

export function AddCoursePanel({
  departments,
  defaultDeptId,
}: {
  departments: DeptOption[];
  defaultDeptId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(createCourseAction, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
    }
  }, [state.ok]);

  return (
    <div className="cos-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div>
          <h2 className="font-lp-display text-[15px] font-semibold text-[var(--m-ink)]">
            Course catalogue
          </h2>
          <p className="text-[12.5px] text-[var(--m-muted)]">
            Add new subjects, labs, electives, or project courses under any department.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] transition-colors hover:bg-[var(--m-accent)] active:scale-[0.98]"
        >
          {open ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          {open ? "Close form" : "Add course"}
        </button>
      </div>

      {open && (
        <form
          ref={formRef}
          action={action}
          className="flex flex-col gap-4 border-t border-[var(--m-rule)] bg-[#faf9f5] p-5"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Course code" hint="Letters, digits or hyphens">
              <input
                name="code"
                required
                minLength={2}
                maxLength={20}
                placeholder="e.g. CS301"
                className="o-input cos-mono uppercase"
                autoComplete="off"
              />
            </Field>
            <Field label="Course title" wide>
              <input
                name="title"
                required
                minLength={2}
                maxLength={200}
                placeholder="e.g. Database Management Systems"
                className="o-input"
                autoComplete="off"
              />
            </Field>
            <Field label="Type">
              <select name="courseType" defaultValue="core" className="o-input">
                <option value="core">Core</option>
                <option value="elective">Elective</option>
                <option value="lab">Lab</option>
                <option value="project">Project</option>
                <option value="audit">Audit</option>
              </select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Department" wide>
              <select name="departmentId" defaultValue={defaultDeptId ?? ""} className="o-input">
                <option value="">Unassigned / Institute-wide</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.code ? ` (${d.code})` : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Credits">
              <input
                name="credits"
                type="number"
                min={0}
                max={30}
                step="0.5"
                defaultValue={3}
                required
                className="o-input tabular-nums"
              />
            </Field>
            <Field label="Lecture (L)">
              <input
                name="lectureHours"
                type="number"
                min={0}
                max={20}
                defaultValue={3}
                required
                className="o-input tabular-nums"
              />
            </Field>
            <Field label="Tutorial / Lab (T · P)">
              <div className="grid grid-cols-2 gap-2">
                <input
                  name="tutorialHours"
                  type="number"
                  min={0}
                  max={20}
                  defaultValue={0}
                  required
                  aria-label="Tutorial hours"
                  placeholder="T"
                  className="o-input tabular-nums"
                />
                <input
                  name="practicalHours"
                  type="number"
                  min={0}
                  max={20}
                  defaultValue={0}
                  required
                  aria-label="Practical hours"
                  placeholder="P"
                  className="o-input tabular-nums"
                />
              </div>
            </Field>
          </div>

          <FormMessage state={state} />
          <div className="flex items-center gap-3">
            <SubmitButton pending={pending}>Save course</SubmitButton>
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
