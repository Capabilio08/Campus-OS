"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Camera, QrCode, Search, ShieldCheck, UserPlus, X } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "./Form";
import type { FormState } from "@/lib/campus/auth";
import { DigitalGatePassCard, type GatePassCardData } from "./DigitalGatePassCard";
import { quickSecurityEntryAction } from "@/app/org/campus/front-desk/actions";

export interface ScanLogItem {
  id: string;
  action: string;
  subjectName: string;
  subjectKind: string;
  passCode: string | null;
  actorName: string;
  note: string | null;
  createdAt: string;
}

const ACTION_META: Record<string, { label: string; cls: string }> = {
  pass_issued: { label: "Issued", cls: "bg-[#e9f2fb] text-[#4361ee]" },
  pass_exit: { label: "Exited", cls: "bg-[#fef4e6] text-[#a14b07]" },
  pass_return: { label: "Returned", cls: "bg-[#eef1fb] text-[#0c1020]" },
  pass_cancel: { label: "Cancelled", cls: "bg-[#fdeeee] text-[#b42318]" },
  visitor_in: { label: "Visitor IN", cls: "bg-[#eef1fb] text-[#0c1020]" },
  parent_in: { label: "Parent IN", cls: "bg-[#e9f2fb] text-[#4361ee]" },
  student_in: { label: "Student IN", cls: "bg-[#eef1fb] text-[#0c1020]" },
  visitor_out: { label: "Visitor OUT", cls: "bg-[#f4f2ec] text-[#4b5b61]" },
};

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => {
  detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
};

/** Security Gate Desk: scan/verify student & staff QR gate passes, allow visitors/parents IN, and view live scan history. */
export function SecurityGateDesk({
  canEdit,
  activePasses,
  scanHistory,
}: {
  canEdit: boolean;
  activePasses: GatePassCardData[];
  scanHistory: ScanLogItem[];
}) {
  const [code, setCode] = useState("");
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<GatePassCardData | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [entryState, entryAction, entryPending] = useActionState<FormState, FormData>(quickSecurityEntryAction, {});

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOn(false);
  };

  useEffect(() => () => stopCamera(), []);

  const lookupCode = async (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) return;
    setSearching(true);
    setLookupError(null);
    try {
      const res = await fetch(`/api/campus/front-desk/scan?code=${encodeURIComponent(trimmed)}`);
      const json = (await res.json()) as { pass?: GatePassCardData | null; error?: string };
      if (!res.ok || !json.pass) {
        setFound(null);
        setLookupError(json.error ?? "Pass not found.");
      } else {
        setFound(json.pass);
      }
    } catch {
      setLookupError("Network error while verifying pass.");
    } finally {
      setSearching(false);
    }
  };

  const startCameraScan = async () => {
    setLookupError(null);
    const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!BD || !navigator.mediaDevices?.getUserMedia) {
      setLookupError("Live camera QR scanning isn't supported in this browser. Use a handheld QR scanner or type the pass code (e.g. GP-26-...).");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setCameraOn(true);
      const detector = new BD({ formats: ["qr_code"] });
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        if (videoRef.current.readyState >= 2) {
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              const val = codes[0].rawValue;
              setCode(val);
              stopCamera();
              await lookupCode(val);
              return;
            }
          } catch {
            // continue scanning
          }
        }
        requestAnimationFrame(tick);
      };
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          requestAnimationFrame(tick);
        }
      }, 60);
    } catch {
      setLookupError("Camera permission denied. Type the pass code or use a handheld QR scanner.");
      stopCamera();
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Scanner & verification card */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="cos-card flex flex-col gap-4 p-5 lg:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="cos-chip h-11 w-11 rounded-[12px]">
                <QrCode size={20} aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-lp-display text-[18px] font-semibold text-[var(--m-ink)]">
                  Scan or verify gate pass
                </h2>
                <p className="text-[12.5px] text-[var(--m-muted)]">
                  Scan with a handheld QR reader, use the camera, or enter the pass code (e.g. <span className="cos-mono">GP-26-A1B2C3</span>).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={cameraOn ? stopCamera : startCameraScan}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--m-rule)] bg-[#fff] px-3.5 py-2 text-[12px] font-semibold text-[var(--m-ink)] hover:border-[var(--m-accent)]"
            >
              {cameraOn ? <X size={14} /> : <Camera size={14} />}
              {cameraOn ? "Stop camera" : "Camera scan"}
            </button>
          </div>

          {cameraOn && (
            <div className="overflow-hidden rounded-xl border border-[var(--m-rule)] bg-[#0c1020]">
              <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookupCode(code);
            }}
            className="flex flex-wrap items-center gap-2.5"
          >
            <div className="relative min-w-[220px] flex-1">
              <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--m-muted)]" aria-hidden="true" />
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Scan QR or enter pass code (GP-26-…)…"
                autoFocus
                className="o-input !pl-10 cos-mono uppercase"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !code.trim()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-5 py-2.5 text-[13px] font-semibold text-[#fff] hover:bg-[var(--m-accent)] disabled:opacity-50"
            >
              <ShieldCheck size={15} aria-hidden="true" />
              {searching ? "Checking…" : "Verify pass"}
            </button>
          </form>

          {lookupError && (
            <p role="alert" className="rounded-xl border border-[#f4c7c4] bg-[#fdeeee] px-4 py-2.5 text-[13px] font-medium text-[#b42318]">
              {lookupError}
            </p>
          )}

          {found && (
            <DigitalGatePassCard
              pass={found}
              canEdit={canEdit}
              qrSize={108}
              onStatusChanged={(next) => setFound((prev) => (prev ? { ...prev, status: next } : null))}
            />
          )}
        </section>

        {/* Quick Visitor / Parent / Student Gate Entry */}
        <section className="cos-card flex flex-col gap-4 p-5 lg:col-span-5">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#eef1fb] text-[#4361ee]">
              <UserPlus size={19} aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-lp-display text-[16.5px] font-semibold text-[var(--m-ink)]">
                Allow visitor / parent IN
              </h2>
              <p className="text-[12px] text-[var(--m-muted)]">
                Quick gate entry register recorded straight into Security history.
              </p>
            </div>
          </div>

          {canEdit ? (
            <form action={entryAction} className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Type">
                  <select name="visitorType" defaultValue="visitor" className="o-input !py-2 !text-[13px]">
                    <option value="visitor">Visitor</option>
                    <option value="parent">Parent</option>
                    <option value="student">Student</option>
                  </select>
                </Field>
                <Field label="Badge no.">
                  <input name="badgeNo" placeholder="G-12" className="o-input !py-2 !text-[13px]" />
                </Field>
              </div>
              <Field label="Full name *">
                <input name="visitorName" required placeholder="Visitor or parent name" className="o-input !py-2 !text-[13px]" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Mobile">
                  <input name="phone" inputMode="tel" placeholder="9876543210" className="o-input !py-2 !text-[13px]" />
                </Field>
                <Field label="Meeting with">
                  <input name="meetingWith" placeholder="HOD CSE / Office" className="o-input !py-2 !text-[13px]" />
                </Field>
              </div>
              <Field label="Purpose *">
                <input name="purpose" required placeholder="Admission inquiry / Meeting ward" className="o-input !py-2 !text-[13px]" />
              </Field>
              <FormMessage state={entryState} />
              <div>
                <SubmitButton pending={entryPending}>Allow entry &amp; log</SubmitButton>
              </div>
            </form>
          ) : (
            <p className="text-[13px] text-[var(--m-muted)]">View-only role. Security entry logging requires admin access.</p>
          )}
        </section>
      </div>

      {/* Active passes waiting at the gate */}
      <section className="flex flex-col gap-3">
        <h3 className="font-lp-display text-[17px] font-semibold text-[var(--m-ink)]">
          Active gate passes ({activePasses.length})
        </h3>
        {activePasses.length === 0 ? (
          <div className="cos-card border-dashed p-8 text-center text-[13px] text-[var(--m-muted)]">
            No active gate passes waiting for exit or return right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {activePasses.map((p) => (
              <DigitalGatePassCard key={p.id} pass={p} canEdit={canEdit} qrSize={88} compact />
            ))}
          </div>
        )}
      </section>

      {/* Security Scan & Gate Activity History */}
      <section className="flex flex-col gap-3">
        <h3 className="font-lp-display text-[17px] font-semibold text-[var(--m-ink)]">
          Security gate history ({scanHistory.length})
        </h3>
        {scanHistory.length === 0 ? (
          <div className="cos-card border-dashed p-8 text-center text-[13px] text-[var(--m-muted)]">
            Every gate pass scan, exit, return, and visitor entry appears here.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {scanHistory.map((log) => {
              const meta = ACTION_META[log.action] ?? { label: log.action, cls: "bg-[#f4f2ec] text-[#4b5b61]" };
              return (
                <article key={log.id} className="cos-card flex flex-col gap-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-lp-display text-[14.5px] font-semibold text-[var(--m-ink)]">
                        {log.subjectName}
                      </p>
                      <p className="cos-mono text-[10.5px] uppercase text-[var(--m-muted)]">
                        {log.subjectKind}
                        {log.passCode ? ` · ${log.passCode}` : ""}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${meta.cls}`}>
                      {meta.label}
                    </span>
                  </div>
                  {log.note && <p className="text-[12.5px] leading-snug text-[var(--m-muted)]">{log.note}</p>}
                  <p className="cos-mono mt-auto text-[10.5px] text-[var(--m-off)]">
                    By {log.actorName} ·{" "}
                    {new Date(log.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
