"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { Field, FormMessage, PersonPicker, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";

export interface OpsField {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "email" | "textarea" | "select" | "checkbox" | "student" | "hidden";
  placeholder?: string;
  required?: boolean;
  defaultValue?: string;
  wide?: boolean;
  hint?: string;
  options?: { value: string; label: string }[];
}

/** Consistent, accessible collapsible form drawer for Campus OS modules (never clips PersonPicker dropdowns). */
export function OpsFormPanel({
  title,
  subtitle,
  buttonLabel,
  submitLabel,
  action,
  fields,
  defaultOpen = false,
}: {
  title: string;
  subtitle?: string;
  buttonLabel: string;
  submitLabel: string;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  fields: OpsField[];
  defaultOpen?: boolean;
}) {
  const formId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
    }
  }, [state.ok]);

  return (
    <div className="cos-card">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-[15px] px-5 py-3.5">
        <div>
          <h2 className="font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[13px] text-[var(--m-muted)]">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={open ? formId : undefined}
          className={open ? "o-btn-ghost" : "o-btn"}
        >
          {open ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          {open ? "Close" : buttonLabel}
        </button>
      </div>

      {open && (
        <form
          id={formId}
          ref={formRef}
          action={formAction}
          className="flex flex-col gap-4 rounded-b-[15px] border-t border-[var(--m-rule)] bg-[#faf9f5] p-4 sm:p-5"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => {
              if (f.type === "hidden") {
                return <input key={f.name} type="hidden" name={f.name} value={f.defaultValue ?? ""} />;
              }
              if (f.type === "student") {
                return (
                  <div key={f.name} className={f.wide ? "sm:col-span-2" : ""}>
                    <PersonPicker kind="student" name={f.name} label={f.label} required={f.required} />
                  </div>
                );
              }
              if (f.type === "checkbox") {
                return (
                  <label
                    key={f.name}
                    className={`flex items-center gap-2.5 rounded-[10px] border border-[var(--m-rule)] bg-[#fff] px-3.5 py-2.5 text-[13px] font-medium text-[var(--m-ink)] ${f.wide ? "sm:col-span-2" : ""}`}
                  >
                    <input type="checkbox" name={f.name} defaultChecked={f.defaultValue === "true"} className="h-4 w-4 accent-[#4361ee]" />
                    <span>{f.label}</span>
                  </label>
                );
              }
              if (f.type === "textarea") {
                return (
                  <Field key={f.name} label={f.label} hint={f.hint} wide={f.wide ?? true}>
                    <textarea
                      name={f.name}
                      rows={3}
                      required={f.required}
                      defaultValue={f.defaultValue}
                      placeholder={f.placeholder}
                      className="o-input resize-y"
                    />
                  </Field>
                );
              }
              if (f.type === "select") {
                return (
                  <Field key={f.name} label={f.label} hint={f.hint} wide={f.wide}>
                    <select name={f.name} required={f.required} defaultValue={f.defaultValue ?? ""} className="o-input">
                      {(f.options ?? []).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                );
              }
              return (
                <Field key={f.name} label={f.label} hint={f.hint} wide={f.wide}>
                  <input
                    name={f.name}
                    type={f.type ?? "text"}
                    required={f.required}
                    defaultValue={f.defaultValue}
                    placeholder={f.placeholder}
                    className="o-input"
                  />
                </Field>
              );
            })}
          </div>
          <FormMessage state={state} />
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-app-border pt-4">
            <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="o-btn-ghost"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Crisp inline status transition button calling a bound server action. */
export function OpsActionBtn({
  label,
  tone = "default",
  onAct,
}: {
  label: string;
  tone?: "default" | "primary" | "danger";
  onAct: () => Promise<FormState>;
}) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const cls =
    tone === "primary"
      ? "bg-[var(--m-ink)] text-[#fff] hover:bg-[var(--m-accent)]"
      : tone === "danger"
        ? "border border-[#f4c7c4] bg-[#fff] text-[#b42318] hover:bg-[#fdeeee]"
        : "border border-[var(--m-rule)] bg-[#fff] text-[var(--m-ink)] hover:border-[var(--m-accent)]";
  return (
    <span className="inline-flex flex-col gap-0.5">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setErr(null);
          start(async () => {
            const r = await onAct();
            if (r.error) setErr(r.error);
          });
        }}
        className={`min-h-9 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors disabled:opacity-50 ${cls}`}
      >
        {pending ? "…" : label}
      </button>
      {err && <span className="text-[10.5px] text-[#b42318]">{err}</span>}
    </span>
  );
}
