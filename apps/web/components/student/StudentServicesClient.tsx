"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Building2, Bus, CheckCircle2, Clock, FileText, MapPin, MessageSquareWarning, Phone, QrCode, Star } from "lucide-react";
import type { FormState } from "@/lib/campus/auth";
import { QrCodeImage } from "@/components/campus/QrCodeImage";
import {
  studentRateSurveyAction,
  studentRequestCertificateAction,
  studentSubmitHostelComplaintAction,
} from "@/app/(app)/services/actions";

export interface StudentHostelInfo {
  block: string;
  blockKind: string | null;
  floor: number | null;
  roomNo: string;
  wardenName: string | null;
  wardenPhone: string | null;
}

export interface StudentHostelComplaintItem {
  id: string;
  category: string;
  body: string;
  status: string;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface StudentTransportInfo {
  routeName: string;
  vehicleNo: string | null;
  makeModel: string | null;
  driverName: string | null;
  driverPhone: string | null;
  stopName: string | null;
  pickupTime: string | null;
  stops: { seq: number; name: string; pickupTime: string | null }[];
}

export interface StudentGatePassItem {
  id: string;
  passCode: string;
  reason: string;
  exitPeriod: string | null;
  attendanceNote: string | null;
  status: string;
  issuedAt: string;
  exitedAt: string | null;
  returnedAt: string | null;
  validUntil: string | null;
}

export function StudentServicesTabs({
  initialTab,
  isHostelResident,
  hasBusPass,
  gatePassCount,
  openHostelCount,
  surveyCount,
  certificatesPanel,
  surveysPanel,
  hostelPanel,
  transportPanel,
  passesPanel,
  campusPanel,
  concernsPanel,
}: {
  initialTab?: string;
  isHostelResident: boolean;
  hasBusPass: boolean;
  gatePassCount: number;
  openHostelCount: number;
  surveyCount: number;
  certificatesPanel: ReactNode;
  surveysPanel: ReactNode;
  hostelPanel?: ReactNode;
  transportPanel?: ReactNode;
  passesPanel?: ReactNode;
  campusPanel?: ReactNode;
  concernsPanel?: ReactNode;
}) {
  const validInitial =
    initialTab === "hostel" && isHostelResident
      ? "hostel"
      : initialTab === "transport" && hasBusPass
        ? "transport"
        : initialTab === "campus" ? "campus" : initialTab === "concerns" ? "concerns"
        : initialTab === "passes"
          ? "passes"
          : initialTab === "surveys"
            ? "surveys"
            : "certificates";
  const [tab, setTab] = useState<"certificates" | "surveys" | "hostel" | "transport" | "passes" | "campus" | "concerns">(validInitial);

  const tabs: { key: "certificates" | "surveys" | "hostel" | "transport" | "passes" | "campus" | "concerns"; label: string; icon: typeof FileText; badge?: number }[] = [
    { key: "certificates", label: "Certificates", icon: FileText },
    { key: "surveys", label: "Surveys", icon: Star, badge: surveyCount > 0 ? surveyCount : undefined },
    { key: "campus", label: "Clubs & scholarships", icon: Star },
    { key: "concerns", label: "Raise a concern", icon: MessageSquareWarning },
    { key: "passes", label: "Gate passes", icon: QrCode, badge: gatePassCount > 0 ? gatePassCount : undefined },
    ...(hasBusPass ? [{ key: "transport" as const, label: "Bus pass", icon: Bus }] : []),
    ...(isHostelResident
      ? [{ key: "hostel" as const, label: "Hostel complaints", icon: MessageSquareWarning, badge: openHostelCount > 0 ? openHostelCount : undefined }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <div role="tablist" aria-label="Student services sections" className="flex gap-1.5 overflow-x-auto border-b border-app-border pb-0">
        {tabs.map((t) => {
          const active = tab === t.key;
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.key)}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-[13.5px] font-semibold transition-colors ${
                active
                  ? "border-[var(--m-accent)] text-[var(--m-ink)]"
                  : "border-transparent text-app-muted hover:text-[var(--m-ink)]"
              }`}
            >
              <Icon size={15} aria-hidden="true" />
              {t.label}
              {t.badge !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    t.key === "hostel" ? "bg-[#fef4e6] text-[#a14b07]" : "bg-[#e6f3f0] text-[#0a5b51]"
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === "certificates" && certificatesPanel}
      {tab === "surveys" && surveysPanel}
      {tab === "campus" && campusPanel}
      {tab === "concerns" && concernsPanel}
      {tab === "passes" && passesPanel}
      {tab === "transport" && hasBusPass && transportPanel}
      {tab === "hostel" && isHostelResident && hostelPanel}
    </div>
  );
}

export function StudentGatePassesPanel({ passes }: { passes: StudentGatePassItem[] }) {
  const fmtDt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

  if (passes.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-app-border bg-white px-6 py-12 text-center text-[13.5px] text-app-muted">
        No digital gate passes issued yet. When the office grants you permission to leave campus, your scannable QR pass appears here.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {passes.map((p) => {
        const isActive = p.status === "issued" || p.status === "exited";
        return (
          <article key={p.id} className="flex overflow-hidden rounded-2xl border border-app-border bg-white">
            <div className="flex flex-1 flex-col gap-2 p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono text-[12px] font-bold text-app-charcoal">{p.passCode}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    p.status === "returned"
                      ? "bg-app-success-container text-app-success"
                      : p.status === "exited"
                        ? "bg-app-warning-container text-app-warning"
                        : p.status === "cancelled"
                          ? "bg-[#fdeeee] text-[#b42318]"
                          : "bg-app-blue-container text-app-blue"
                  }`}
                >
                  {p.status === "exited" ? "Checked out" : p.status === "issued" ? "Show at gate" : p.status}
                </span>
              </div>
              <p className="text-[14px] font-medium text-app-charcoal">{p.reason}</p>
              {p.exitPeriod && <p className="text-[12px] font-semibold text-[#0d7366]">{p.exitPeriod}</p>}
              {p.attendanceNote && <p className="rounded-lg bg-[#fef4e6] px-2.5 py-1 text-[11.5px] text-[#a14b07]">{p.attendanceNote}</p>}
              <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-2 text-[11.5px] text-app-muted">
                <span>Issued: {fmtDt(p.issuedAt)}</span>
                {p.exitedAt && <span>Exited: {fmtDt(p.exitedAt)}</span>}
                {p.returnedAt && <span>Returned: {fmtDt(p.returnedAt)}</span>}
              </div>
            </div>
            {isActive && (
              <div className="flex shrink-0 flex-col items-center justify-center border-l border-dashed border-app-border bg-[#f8faf9] p-4">
                <QrCodeImage value={p.passCode} size={108} label={`Gate pass QR ${p.passCode}`} />
                <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-app-muted">Scan at gate</span>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

export function StudentTransportCard({ info }: { info: StudentTransportInfo }) {
  return (
    <div className="flex flex-col gap-5">
      <article className="flex flex-col gap-5 rounded-2xl border border-app-border bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#f5eee6] text-[#854a14]">
              <Bus size={22} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-app-muted">College bus pass</p>
              <h2 className="font-lp-display text-[20px] font-semibold leading-snug text-app-charcoal">
                {info.routeName}
              </h2>
              <p className="text-[13px] font-medium text-[#854a14]">
                Bus {info.vehicleNo ?? "number not assigned"}
                {info.makeModel ? ` · ${info.makeModel}` : ""}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#e6f3f0] px-3 py-1 text-[11.5px] font-semibold text-[#0a5b51]">
            Assigned
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-app-border bg-[#f8faf9] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-app-muted">Boarding stop</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-[15px] font-semibold text-app-charcoal">
              <MapPin size={15} className="text-[#854a14]" aria-hidden="true" />
              {info.stopName ?? "Not set"}
            </p>
            <p className="mt-0.5 text-[12px] text-app-muted">
              {info.pickupTime ? `Pickup at ${info.pickupTime}` : "Pickup time not set"}
            </p>
          </div>
          <div className="rounded-xl border border-app-border bg-[#f8faf9] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-app-muted">Driver name</p>
            <p className="mt-1 text-[15px] font-semibold text-app-charcoal">
              {info.driverName ?? "To be assigned"}
            </p>
            <p className="mt-0.5 text-[12px] text-app-muted">Route driver</p>
          </div>
          <div className="rounded-xl border border-app-border bg-[#f8faf9] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-app-muted">Driver contact</p>
            {info.driverPhone ? (
              <a
                href={`tel:${info.driverPhone}`}
                className="mt-1 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#0d7366] hover:underline"
              >
                <Phone size={15} aria-hidden="true" />
                {info.driverPhone}
              </a>
            ) : (
              <p className="mt-1 text-[15px] font-semibold text-app-muted">Not recorded</p>
            )}
            <p className="mt-0.5 text-[12px] text-app-muted">Tap to call</p>
          </div>
        </div>
      </article>

      {info.stops.length > 0 && (
        <article className="rounded-2xl border border-app-border bg-white p-5">
          <h3 className="font-lp-display text-[16px] font-semibold text-app-charcoal">All stops on your route</h3>
          <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {info.stops.map((s) => {
              const mine = info.stopName && s.name.toLowerCase() === info.stopName.toLowerCase();
              return (
                <li
                  key={`${s.seq}-${s.name}`}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                    mine
                      ? "border-[#0d7366] bg-[#e6f3f0]"
                      : "border-app-border bg-[#fff]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[12px] font-bold ${
                        mine ? "bg-[#0d7366] text-white" : "bg-[#f3f5f4] text-app-charcoal"
                      }`}
                    >
                      {s.seq}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-app-charcoal">{s.name}</p>
                      {mine && <p className="text-[11px] font-semibold text-[#0a5b51]">Your stop</p>}
                    </div>
                  </div>
                  <span className="shrink-0 text-[12px] font-medium text-app-muted">
                    {s.pickupTime ?? "—"}
                  </span>
                </li>
              );
            })}
          </ol>
        </article>
      )}
    </div>
  );
}

export function StudentHostelComplaintForm({
  hostel,
  complaints,
}: {
  hostel: StudentHostelInfo;
  complaints: StudentHostelComplaintItem[];
}) {
  const [body, setBody] = useState("");
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const res = await studentSubmitHostelComplaintAction(prev, fd);
    if (res.ok) setBody("");
    return res;
  }, {});

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="flex flex-col gap-6">
      {/* Room & warden summary card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-app-border bg-white p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#e6f3f0] text-[#0d7366]">
            <Building2 size={20} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-app-muted">Your hostel room</p>
            <h2 className="font-lp-display text-[17px] font-semibold text-app-charcoal">
              Block {hostel.block}
              {hostel.floor !== null ? ` · Floor ${hostel.floor}` : ""} · Room {hostel.roomNo}
            </h2>
            {hostel.blockKind && (
              <p className="text-[12.5px] capitalize text-app-muted">{hostel.blockKind} hostel</p>
            )}
          </div>
        </div>
        {(hostel.wardenName || hostel.wardenPhone) && (
          <div className="rounded-xl border border-app-border bg-[#f8faf9] px-3.5 py-2 text-[12.5px]">
            <p className="font-semibold text-app-charcoal">{hostel.wardenName || "Hostel Warden"}</p>
            {hostel.wardenPhone && <p className="text-app-muted">{hostel.wardenPhone}</p>}
          </div>
        )}
      </div>

      {/* Submit new complaint form */}
      <form action={action} className="flex flex-col gap-4 rounded-2xl border border-app-border bg-white p-5">
        <div>
          <h3 className="font-lp-display text-[17px] font-semibold text-app-charcoal">Raise a hostel complaint</h3>
          <p className="mt-0.5 text-[13px] text-app-muted">
            Your complaint alerts both the Hostel Admin and College Admin immediately. When it is resolved, you will receive a notification here.
          </p>
        </div>

        <label className="flex max-w-xs flex-col gap-1.5 text-[13px] font-semibold text-app-charcoal">
          Category
          <select name="category" defaultValue="room" className="rounded-xl border border-app-border bg-white px-3.5 py-2.5 text-[13.5px] font-normal">
            <option value="room">Room issue</option>
            <option value="maintenance">Maintenance (water, fan, lights, Wi-Fi)</option>
            <option value="mess">Mess / Food quality</option>
            <option value="other">Other</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-app-charcoal">
          Describe the issue
          <textarea
            name="body"
            rows={3}
            minLength={5}
            maxLength={500}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="e.g. Ceiling fan regulator not working in our room since yesterday morning."
            className="rounded-xl border border-app-border bg-white px-3.5 py-2.5 text-[13.5px] font-normal"
          />
          <span className="self-end text-[11px] font-normal text-app-muted">{body.length} / 500</span>
        </label>

        {state.error && (
          <p role="alert" className="rounded-xl border border-[#f4c7c4] bg-[#fdeeee] px-3.5 py-2.5 text-[13px] font-medium text-[#b42318]">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p role="status" className="rounded-xl border border-[#b7dcd5] bg-[#e6f3f0] px-3.5 py-2.5 text-[13px] font-medium text-[#0a5b51]">
            {state.ok}
          </p>
        )}

        <div>
          <button
            type="submit"
            disabled={pending || body.trim().length < 5}
            className="rounded-full bg-[var(--m-ink)] px-5 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {pending ? "Submitting…" : "Submit complaint"}
          </button>
        </div>
      </form>

      {/* Complaint history cards */}
      <div className="flex flex-col gap-3">
        <h3 className="font-lp-display text-[17px] font-semibold text-app-charcoal">Your complaints</h3>
        {complaints.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-app-border bg-white px-6 py-10 text-center text-[13px] text-app-muted">
            You haven&apos;t submitted any hostel complaints yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {complaints.map((c) => {
              const resolved = c.status === "resolved";
              return (
                <article key={c.id} className="flex h-full flex-col gap-2.5 rounded-2xl border border-app-border bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded bg-[#f3f5f4] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#0d7366]">
                      {c.category}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        resolved ? "bg-app-success-container text-app-success" : "bg-app-warning-container text-app-warning"
                      }`}
                    >
                      {resolved ? <CheckCircle2 size={12} aria-hidden="true" /> : <Clock size={12} aria-hidden="true" />}
                      {resolved ? "Resolved" : "Open"}
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-app-charcoal">{c.body}</p>
                  {resolved && c.resolutionNote && (
                    <p className="rounded-lg border border-[#b7dcd5] bg-[#e6f3f0] px-3 py-2 text-[12px] text-[#0a5b51]">
                      <strong>Admin note:</strong> {c.resolutionNote}
                    </p>
                  )}
                  <p className="mt-auto text-[11.5px] text-app-muted">
                    Submitted {fmtDate(c.createdAt)}
                    {c.resolvedAt ? ` · Resolved ${fmtDate(c.resolvedAt)}` : " · Awaiting admin review"}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function StudentCertificateForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(studentRequestCertificateAction, {});

  return (
    <form action={action} className="flex flex-col gap-4 rounded-2xl border border-app-border bg-white p-5">
      <div>
        <h2 className="font-lp-display text-[17px] font-semibold text-app-charcoal">Request a certificate</h2>
        <p className="mt-0.5 text-[13px] text-app-muted">
          Submit your request here. The college office will confirm it, prepare the document, and notify you when ready.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-app-charcoal">
          Certificate type
          <select name="certType" defaultValue="bonafide" className="rounded-xl border border-app-border bg-white px-3.5 py-2.5 text-[13.5px] font-normal">
            <option value="bonafide">Bonafide certificate</option>
            <option value="study_conduct">Study & conduct certificate</option>
            <option value="transfer">Transfer certificate (TC)</option>
            <option value="migration">Migration certificate</option>
            <option value="fee_structure">Fee structure letter</option>
            <option value="noc">No Objection Certificate (NOC)</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-app-charcoal">
          Purpose (optional)
          <input name="purpose" placeholder="e.g. Education loan, passport, internship" className="rounded-xl border border-app-border bg-white px-3.5 py-2.5 text-[13.5px] font-normal" />
        </label>
      </div>
      {state.error && <p role="alert" className="rounded-xl border border-[#f4c7c4] bg-[#fdeeee] px-3.5 py-2.5 text-[13px] font-medium text-[#b42318]">{state.error}</p>}
      {state.ok && <p role="status" className="rounded-xl border border-[#b7dcd5] bg-[#e6f3f0] px-3.5 py-2.5 text-[13px] font-medium text-[#0a5b51]">{state.ok}</p>}
      <div>
        <button type="submit" disabled={pending} className="rounded-full bg-[var(--m-ink)] px-5 py-2.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60">
          {pending ? "Submitting…" : "Submit request"}
        </button>
      </div>
    </form>
  );
}

export function StudentSurveyCard({
  survey,
  existingRating,
  existingComment,
}: {
  survey: { id: string; title: string; closesOn: string | null };
  existingRating: number | null;
  existingComment: string | null;
}) {
  const [stars, setStars] = useState<number>(existingRating ?? 0);
  const [state, action, pending] = useActionState<FormState, FormData>(studentRateSurveyAction, {});

  return (
    <form action={action} className="flex flex-col gap-3 rounded-2xl border border-app-border bg-white p-5">
      <input type="hidden" name="surveyId" value={survey.id} />
      <input type="hidden" name="rating" value={stars} />
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-lp-display text-[15.5px] font-semibold text-app-charcoal">{survey.title}</h3>
          {survey.closesOn && <p className="mt-0.5 text-[12px] text-app-muted">Closes {survey.closesOn}</p>}
        </div>
        {existingRating && (
          <span className="rounded-full bg-app-success-container px-2.5 py-1 text-[11px] font-semibold text-app-success">
            Rated {existingRating}/5
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5" role="radiogroup" aria-label={`Rate ${survey.title}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setStars(n)}
            aria-label={`${n} out of 5 stars`}
            className="rounded-lg p-1 transition-transform hover:scale-110"
          >
            <Star
              size={22}
              className={n <= stars ? "fill-[#d97706] text-[#d97706]" : "text-app-border"}
            />
          </button>
        ))}
        <span className="ml-2 text-[12px] font-medium text-app-muted">
          {stars > 0 ? `${stars} / 5` : "Select rating"}
        </span>
      </div>

      <textarea
        name="comment"
        rows={2}
        defaultValue={existingComment ?? ""}
        placeholder="Optional feedback comment…"
        className="rounded-xl border border-app-border bg-white px-3 py-2 text-[13px]"
      />
      {state.error && <p role="alert" className="text-[12.5px] font-medium text-[#b42318]">{state.error}</p>}
      {state.ok && <p role="status" className="text-[12.5px] font-medium text-[#0a5b51]">{state.ok}</p>}
      <div>
        <button
          type="submit"
          disabled={pending || stars < 1}
          className="rounded-full bg-[var(--m-ink)] px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Saving…" : existingRating ? "Update rating" : "Submit rating"}
        </button>
      </div>
    </form>
  );
}
