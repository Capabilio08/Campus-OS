"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Ban, Clock, Phone, ShieldCheck } from "lucide-react";
import { Pill } from "@/components/org/ui";
import { QrCodeImage } from "./QrCodeImage";
import { scanGatePassAction } from "@/app/org/campus/front-desk/actions";

export interface GatePassCardData {
  id: string;
  passCode: string;
  studentId: string | null;
  personName: string;
  rollNo: string | null;
  department: string | null;
  kind: string;
  reason: string;
  exitPeriod: string | null;
  attendanceNote: string | null;
  status: string;
  issuedAt: string;
  exitedAt: string | null;
  returnedAt: string | null;
  validUntil: string | null;
  issuedByName: string | null;
  scannedByOut: string | null;
  scannedByIn: string | null;
  parentPhone: string | null;
}

const fmtDt = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

/** Boarding-pass styled Digital QR Gate Pass card with live Security exit/return actions. */
export function DigitalGatePassCard({
  pass,
  canEdit,
  qrSize = 96,
  compact,
  onStatusChanged,
}: {
  pass: GatePassCardData;
  canEdit: boolean;
  qrSize?: number;
  compact?: boolean;
  onStatusChanged?: (next: string) => void;
}) {
  const [pending, start] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);

  const act = (kind: "exit" | "return" | "cancel") => {
    start(async () => {
      const res = await scanGatePassAction(pass.passCode || pass.id, kind);
      setFeedback(res.ok ?? res.error ?? null);
      if (res.ok && onStatusChanged) {
        onStatusChanged(kind === "exit" ? "exited" : kind === "return" ? "returned" : "cancelled");
      }
    });
  };

  const tone: "ok" | "warn" | "bad" | "info" | "neutral" =
    pass.status === "returned"
      ? "ok"
      : pass.status === "exited"
        ? "warn"
        : pass.status === "cancelled"
          ? "bad"
          : "info";

  const statusLabel =
    pass.status === "exited"
      ? "Off campus (with permission)"
      : pass.status === "returned"
        ? "Returned"
        : pass.status === "cancelled"
          ? "Cancelled"
          : "Ready to scan";

  const stripClass =
    pass.status === "exited"
      ? "bg-[#fef4e6] border-[#f5d8aa]"
      : pass.status === "returned"
        ? "bg-[#eef1fb] border-[#cfd6f7]"
        : pass.status === "cancelled"
          ? "bg-[#fdeeee] border-[#f4c7c4]"
          : "bg-[#f3f6f5] border-[var(--m-rule)]";

  return (
    <article className="cos-card flex h-full flex-col overflow-hidden">
      {/* Digital pass header strip */}
      <div className={`flex items-center justify-between gap-2 border-b px-4 py-2.5 ${stripClass}`}>
        <div className="flex items-center gap-2">
          <ShieldCheck size={14} className="text-[#4361ee]" aria-hidden="true" />
          <span className="cos-mono text-[11.5px] font-bold tracking-[0.04em] text-[var(--m-ink)]">
            {pass.passCode}
          </span>
        </div>
        <Pill tone={tone}>{statusLabel}</Pill>
      </div>

      {/* Main ticket body with scannable QR */}
      <div className="flex flex-1 gap-4 p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div>
            {pass.studentId ? (
              <Link
                href={`/org/campus/students/${pass.studentId}`}
                className="block truncate font-lp-display text-[16px] font-semibold text-[var(--m-ink)] hover:text-[var(--m-accent-ink)]"
              >
                {pass.personName}
              </Link>
            ) : (
              <h3 className="truncate font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">
                {pass.personName}
              </h3>
            )}
            <p className="cos-mono truncate text-[11px] uppercase text-[var(--m-muted)]">
              {pass.kind}
              {pass.rollNo ? ` · ${pass.rollNo}` : ""}
              {pass.department ? ` · ${pass.department}` : ""}
            </p>
          </div>

          <p className="text-[13px] leading-snug text-[var(--m-ink)]">{pass.reason}</p>

          {(pass.exitPeriod || pass.attendanceNote) && (
            <div className="flex flex-wrap gap-1.5">
              {pass.exitPeriod && (
                <span className="cos-mono inline-flex items-center gap-1 rounded bg-[#f4f2ec] px-2 py-0.5 text-[10.5px] font-semibold text-[#4361ee]">
                  <Clock size={10.5} aria-hidden="true" />
                  {pass.exitPeriod}
                </span>
              )}
              {pass.attendanceNote && (
                <span className="rounded bg-[#fef4e6] px-2 py-0.5 text-[11px] font-medium text-[#a14b07]">
                  {pass.attendanceNote}
                </span>
              )}
            </div>
          )}

          {!compact && (
            <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[var(--m-muted)]">
              <div>
                <dt className="uppercase text-[var(--m-off)]">Issued</dt>
                <dd className="cos-mono text-[var(--m-ink)]">{fmtDt(pass.issuedAt)}</dd>
              </div>
              {pass.validUntil && (
                <div>
                  <dt className="uppercase text-[var(--m-off)]">Valid till</dt>
                  <dd className="cos-mono text-[var(--m-ink)]">{fmtDt(pass.validUntil)}</dd>
                </div>
              )}
              {pass.exitedAt && (
                <div>
                  <dt className="uppercase text-[var(--m-off)]">Exited</dt>
                  <dd className="cos-mono text-[#a14b07]">{fmtDt(pass.exitedAt)}</dd>
                </div>
              )}
              {pass.returnedAt && (
                <div>
                  <dt className="uppercase text-[var(--m-off)]">Returned</dt>
                  <dd className="cos-mono text-[#0c1020]">{fmtDt(pass.returnedAt)}</dd>
                </div>
              )}
            </dl>
          )}

          {pass.parentPhone && (
            <p className="cos-mono inline-flex items-center gap-1 text-[10.5px] text-[#0c1020]">
              <Phone size={10.5} aria-hidden="true" />
              Parent SMS: {pass.parentPhone}
            </p>
          )}
        </div>

        <QrCodeImage value={pass.passCode} size={qrSize} label={`Gate pass QR ${pass.passCode}`} />
      </div>

      {feedback && (
        <p className="border-t border-[var(--m-rule)] bg-[#eef1fb] px-4 py-2 text-[11.5px] font-medium text-[#0c1020]">
          {feedback}
        </p>
      )}

      {canEdit && (pass.status === "issued" || pass.status === "exited") && (
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-dashed border-[var(--m-rule)] bg-[#fafcfb] px-4 py-3">
          {pass.status === "issued" && (
            <button
              type="button"
              disabled={pending}
              onClick={() => act("exit")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0c1020] px-3 py-1.5 text-[12px] font-semibold text-[#fff] hover:bg-[#4361ee] disabled:opacity-50"
            >
              <ArrowUpRight size={13} aria-hidden="true" />
              {pending ? "Updating…" : "Allow exit"}
            </button>
          )}
          {pass.status === "exited" && (
            <button
              type="button"
              disabled={pending}
              onClick={() => act("return")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4361ee] px-3 py-1.5 text-[12px] font-semibold text-[#fff] hover:opacity-90 disabled:opacity-50"
            >
              <ArrowDownLeft size={13} aria-hidden="true" />
              {pending ? "Updating…" : "Mark returned"}
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => act("cancel")}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[#f4c7c4] bg-[#fff] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#b42318] hover:bg-[#fdeeee] disabled:opacity-50"
          >
            <Ban size={12} aria-hidden="true" />
            Cancel
          </button>
        </div>
      )}
    </article>
  );
}
