"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, X } from "lucide-react";
import { OPEN_TO_OPTIONS, parseTags, type ProfileData, type Qualification } from "@/lib/staff/profile-shared";

async function send(body: unknown): Promise<string | null> {
  const res = await fetch("/api/staff/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return null;
  return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Something went wrong.";
}

function useSend() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(body: unknown): Promise<boolean> {
    setBusy(true);
    setError(null);
    const err = await send(body);
    setBusy(false);
    if (err) setError(err);
    else router.refresh();
    return !err;
  }
  return { run, busy, error };
}

const Err = ({ text }: { text: string | null }) => (text ? <p role="alert" className="mt-2 text-[13px] text-[var(--app-rose)]">{text}</p> : null);

/** Everything a faculty member writes about themselves, in one form. It opens from the "Edit profile" button. */
export function ProfileEditor({ initial }: { initial: ProfileData }) {
  const [open, setOpen] = useState(false);
  const { run, busy, error } = useSend();
  const [quals, setQuals] = useState<Qualification[]>(initial.qualifications);
  const [openTo, setOpenTo] = useState<string[]>(initial.openTo);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const exp = String(d.get("experienceYears") ?? "").trim();
    const ok = await run({
      action: "save",
      headline: String(d.get("headline") ?? ""),
      about: String(d.get("about") ?? ""),
      experienceYears: exp === "" ? null : Number(exp),
      qualifications: quals.filter((q) => q.degree.trim().length >= 2).map((q) => ({ degree: q.degree.trim(), detail: (q.detail ?? "").trim(), ...(q.year ? { year: q.year } : {}) })),
      researchInterests: parseTags(String(d.get("researchInterests") ?? "")),
      openTo,
      pursuing: String(d.get("pursuing") ?? ""),
    });
    if (ok) setOpen(false);
  }

  if (!open) return <button type="button" onClick={() => setOpen(true)} className="o-btn">Edit profile</button>;

  return (
    <form onSubmit={onSubmit} className="st-sheet space-y-5 p-6">
      <div className="flex items-center justify-between">
        <h3 className="st-serif text-[20px] font-semibold">Edit your profile</h3>
        <button type="button" aria-label="Close the editor" onClick={() => setOpen(false)} className="rounded-full p-1.5 hover:bg-[var(--m-ground)]"><X size={18} aria-hidden /></button>
      </div>
      <label className="block text-[13px] font-bold">Headline
        <input name="headline" defaultValue={initial.headline} maxLength={120} className="o-input mt-1 w-full font-normal" placeholder="Teaches machine learning and supervises M.Tech projects" />
      </label>
      <label className="block text-[13px] font-bold">About you
        <textarea name="about" defaultValue={initial.about} maxLength={1500} rows={5} className="o-input mt-1 w-full font-normal" placeholder="What you teach, how you like to teach it, and what you care about." />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-[13px] font-bold">Years of teaching experience
          <input name="experienceYears" type="number" min={0} max={60} defaultValue={initial.experienceYears ?? ""} className="o-input mt-1 w-full font-normal" />
        </label>
        <label className="block text-[13px] font-bold">Studying for (optional)
          <input name="pursuing" defaultValue={initial.pursuing} maxLength={120} className="o-input mt-1 w-full font-normal" placeholder="Ph.D. in Computer Science, in progress" />
        </label>
      </div>

      <fieldset>
        <legend className="text-[13px] font-bold">Qualifications</legend>
        <ul className="mt-2 space-y-2">
          {quals.map((q, i) => (
            <li key={i} className="grid gap-2 sm:grid-cols-[1.4fr_1.4fr_90px_auto]">
              <input aria-label="Degree" value={q.degree} onChange={(e) => setQuals((c) => c.map((x, n) => (n === i ? { ...x, degree: e.target.value } : x)))} className="o-input" placeholder="M.Tech, Computer Science" maxLength={120} />
              <input aria-label="Thesis or specialisation" value={q.detail ?? ""} onChange={(e) => setQuals((c) => c.map((x, n) => (n === i ? { ...x, detail: e.target.value } : x)))} className="o-input" placeholder="Thesis or specialisation" maxLength={160} />
              <input aria-label="Year" type="number" value={q.year ?? ""} onChange={(e) => setQuals((c) => c.map((x, n) => (n === i ? { ...x, year: e.target.value ? Number(e.target.value) : undefined } : x)))} className="o-input" placeholder="Year" min={1960} max={2100} />
              <button type="button" aria-label="Remove this qualification" onClick={() => setQuals((c) => c.filter((_, n) => n !== i))} className="rounded-full p-2 text-[var(--m-off)] hover:text-[var(--app-rose)]"><Trash2 size={15} aria-hidden /></button>
            </li>
          ))}
        </ul>
        {quals.length < 6 && <button type="button" onClick={() => setQuals((c) => [...c, { degree: "", detail: "" }])} className="o-btn-ghost mt-2 inline-flex items-center gap-1.5"><Plus size={14} aria-hidden />Add a qualification</button>}
      </fieldset>

      <label className="block text-[13px] font-bold">Research interests
        <input name="researchInterests" defaultValue={initial.researchInterests.join(", ")} className="o-input mt-1 w-full font-normal" placeholder="Weak supervision, Medical image analysis" />
        <span className="mt-1 block text-[12px] font-normal text-[var(--m-muted)]">Separate them with commas. Up to eight.</span>
      </label>

      <fieldset>
        <legend className="text-[13px] font-bold">Open to</legend>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {OPEN_TO_OPTIONS.map((o) => (
            <li key={o}>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--m-rule)] px-3 py-2 text-[13.5px]">
                <input type="checkbox" checked={openTo.includes(o)} onChange={() => setOpenTo((c) => (c.includes(o) ? c.filter((x) => x !== o) : [...c, o]))} />
                {o}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="o-btn inline-flex items-center gap-2">{busy && <Loader2 size={15} className="animate-spin" aria-hidden />}Save profile</button>
        <button type="button" onClick={() => setOpen(false)} className="o-btn-ghost">Cancel</button>
      </div>
      <Err text={error} />
    </form>
  );
}

export function MentorApply() {
  const { run, busy, error } = useSend();
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const ok = await run({ action: "mentor_apply", topics: parseTags(String(d.get("topics") ?? ""), 6), statement: String(d.get("statement") ?? "") });
    if (ok) form.reset();
  }
  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-3">
      <label className="block text-[13px] font-bold">What you can mentor on
        <input name="topics" required className="o-input mt-1 w-full font-normal" placeholder="Machine learning projects, Final-year project reviews" />
        <span className="mt-1 block text-[12px] font-normal text-[var(--m-muted)]">Separate topics with commas.</span>
      </label>
      <label className="block text-[13px] font-bold">Why you, in a few sentences
        <textarea name="statement" required minLength={20} maxLength={600} rows={4} className="o-input mt-1 w-full font-normal" placeholder="Your experience with student projects, theses you supervised, industry work." />
      </label>
      <button type="submit" disabled={busy} className="o-btn inline-flex items-center gap-2">{busy && <Loader2 size={15} className="animate-spin" aria-hidden />}Send to my Head of Department</button>
      <Err text={error} />
    </form>
  );
}

export function SimpleAction({ body, label, ghost = true }: { body: unknown; label: string; ghost?: boolean }) {
  const { run, busy, error } = useSend();
  return (
    <span>
      <button type="button" disabled={busy} onClick={() => run(body)} className={ghost ? "o-btn-ghost" : "o-btn"}>{busy ? "Working…" : label}</button>
      <Err text={error} />
    </span>
  );
}

export function InsightForm() {
  const { run, busy, error } = useSend();
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = new FormData(form);
    const ok = await run({ action: "insight_add", title: String(d.get("title") ?? ""), body: String(d.get("body") ?? "") });
    if (ok) form.reset();
  }
  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-3 rounded-xl bg-[var(--m-ground)] p-4">
      <label className="block text-[13px] font-bold">Title
        <input name="title" required minLength={3} maxLength={140} className="o-input mt-1 w-full font-normal" placeholder="The exit question I use in every class" />
      </label>
      <label className="block text-[13px] font-bold">What you learned or tried
        <textarea name="body" required minLength={20} maxLength={1200} rows={4} className="o-input mt-1 w-full font-normal" />
      </label>
      <button type="submit" disabled={busy} className="o-btn">Share insight</button>
      <Err text={error} />
    </form>
  );
}

/** The HOD's decision on one mentor application, with an optional note the applicant sees. */
export function MentorDecide({ id, mode }: { id: string; mode: "pending" | "approved" }) {
  const { run, busy, error } = useSend();
  const [note, setNote] = useState("");
  return (
    <div className="mt-3 space-y-2">
      <label className="block text-[12.5px] font-bold">Note to the applicant (optional)
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="o-input mt-1 w-full font-normal" />
      </label>
      <div className="flex flex-wrap gap-2">
        {mode === "pending" ? (
          <>
            <button type="button" disabled={busy} onClick={() => run({ action: "mentor_decide", id, decision: "approve", note: note || undefined })} className="o-btn">Approve as mentor</button>
            <button type="button" disabled={busy} onClick={() => run({ action: "mentor_decide", id, decision: "decline", note: note || undefined })} className="o-btn-ghost">Decline</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => run({ action: "mentor_decide", id, decision: "revoke", note: note || undefined })} className="o-btn-ghost">End mentor status</button>
        )}
      </div>
      <Err text={error} />
    </div>
  );
}
