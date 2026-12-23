"use client";

/* eslint-disable @next/next/no-img-element -- /_next/image is not served on this host, so pictures are plain <img> */

import { useActionState, useEffect, useRef, useState } from "react";
import { FileText, ImagePlus, Send, X } from "lucide-react";
import { Field, FormMessage } from "./Form";
import { createPostAction, savePageAction } from "@/app/org/campus/public/actions";
import { KIND_META, MAX_IMAGES, POST_KINDS, type PostKind } from "@/lib/campus/public-page";
import { mediaUrl as publicUrl } from "@/lib/campus/public-media";
import { setInputFiles, shrinkImage } from "@/lib/campus/shrink-image";
import type { PublicCollege } from "@/lib/campus/public-db";
import type { FormState } from "@/lib/campus/auth";

const input = "h-11 w-full rounded-xl border border-[#e0ddd2] bg-[#fff] px-3.5 font-lp-body text-[14px] text-[#0c1020] outline-none focus:border-[#4361ee]";
const area = "w-full rounded-xl border border-[#e0ddd2] bg-[#fff] px-3.5 py-3 font-lp-body text-[14px] leading-relaxed text-[#0c1020] outline-none focus:border-[#4361ee]";
const none: FormState = {};

export function PostComposer({ onPosted, initialKind = "update" }: { onPosted?: () => void; initialKind?: PostKind }) {
  const [state, action, pending] = useActionState(createPostAction, none);
  const [kind, setKind] = useState<PostKind>(initialKind);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const photos = useRef<HTMLInputElement>(null);

  // After a successful post the form is cleared, and the old previews are released.
  useEffect(() => {
    if (state.ok) {
      form.current?.reset();
      onPosted?.();
    }
  }, [state, onPosted]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const [prevState, setPrevState] = useState(state);
  if (prevState !== state) {
    setPrevState(state);
    if (state.ok) setPreviews([]);
  }

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(e.target.files ?? []).slice(0, MAX_IMAGES);
    if (chosen.length === 0) return setPreviews([]);
    setBusy(true);
    const small = await Promise.all(chosen.map((f) => shrinkImage(f, { maxEdge: 1600 })));
    setInputFiles(e.target, small);
    setPreviews(small.map((f) => URL.createObjectURL(f)));
    setBusy(false);
  }
  function clearPhotos() {
    if (photos.current) photos.current.value = "";
    setPreviews([]);
  }

  return (
    <form ref={form} action={action} className="flex flex-col gap-4">
      <fieldset className="flex flex-wrap gap-2" aria-label="Kind of post">
        {POST_KINDS.map((k) => {
          const m = KIND_META[k];
          const on = kind === k;
          return (
            <label key={k} title={m.hint} className="cursor-pointer rounded-full border px-3.5 py-1.5 font-lp-body text-[13px] font-bold transition-colors" style={on ? { background: m.color, borderColor: m.color, color: "#fff" } : { background: "#fff", borderColor: "#e0ddd2", color: "#0c1020" }}>
              <input type="radio" name="kind" value={k} checked={on} onChange={() => setKind(k)} className="sr-only" />
              {m.label}
            </label>
          );
        })}
      </fieldset>
      <p className="-mt-2 font-lp-body text-[12.5px] text-[#5b6075]">{KIND_META[kind].hint}.</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Headline" wide><input name="title" required minLength={3} maxLength={160} className={input} placeholder="What do you want people to know?" /></Field>
        <Field label="Post" wide hint="Leave a blank line between paragraphs. Web links become clickable.">
          <textarea name="body" required maxLength={8000} rows={5} className={area} placeholder="Tell the story: who, what, when and why it matters" />
        </Field>
        {kind === "event" && <Field label="Date and time of the event"><input type="datetime-local" name="eventOn" required className={input} /></Field>}
      </div>

      <div>
        <p className="mb-2 font-lp-body text-[13px] font-bold text-[#0c1020]">Photos <span className="font-normal text-[#5b6075]">(up to {MAX_IMAGES}, they are shrunk for you)</span></p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#cfcbbd] bg-[#fff] px-4 py-3 font-lp-body text-[13.5px] font-bold text-[#0c1020] hover:bg-[#faf8f2]">
            <ImagePlus size={17} aria-hidden /> {busy ? "Preparing…" : previews.length ? "Change photos" : "Add photos"}
            <input ref={photos} type="file" name="photos" multiple accept="image/png,image/jpeg,image/webp" onChange={pick} className="sr-only" />
          </label>
          {previews.map((u) => <img key={u} src={u} alt="" className="h-14 w-14 rounded-xl border border-[#e0ddd2] object-cover" />)}
          {previews.length > 0 && <button type="button" onClick={clearPhotos} className="inline-flex items-center gap-1 font-lp-body text-[12.5px] font-bold text-[#b4141f]"><X size={14} aria-hidden /> Remove</button>}
        </div>
      </div>

      <label className="flex flex-wrap items-center gap-3 font-lp-body text-[13px] font-bold text-[#0c1020]">
        <span className="inline-flex items-center gap-2"><FileText size={16} aria-hidden /> Brochure or PDF (optional)</span>
        <input type="file" name="attachment" accept="application/pdf" className="font-normal file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#f1efe8] file:px-3 file:py-1.5 file:font-bold" />
      </label>

      <label className="flex items-center gap-2 font-lp-body text-[13.5px] font-semibold"><input type="checkbox" name="pinned" className="h-4 w-4 accent-[#0c1020]" /> Pin to the top of the page</label>

      <FormMessage state={state} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" name="intent" value="publish" disabled={pending || busy} className="pp-btn primary"><Send size={15} aria-hidden />{pending ? "Posting…" : "Post to the page"}</button>
        <button type="submit" name="intent" value="draft" disabled={pending || busy} className="pp-btn">Save as draft</button>
      </div>
    </form>
  );
}

function ImagePick({ name, label, hint, maxEdge, current, removeName }: { name: string; label: string; hint: string; maxEdge: number; current: string | null; removeName: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return setPreview(null);
    const small = await shrinkImage(f, { maxEdge });
    setInputFiles(e.target, [small]);
    setPreview(URL.createObjectURL(small));
  }
  const shown = preview ?? (current ? publicUrl(current) : null);
  return (
    <Field label={label} hint={hint}>
      <span className="flex items-center gap-3 rounded-xl border border-[#e0ddd2] bg-[#fff] p-2.5">
        {shown ? <img src={shown} alt="" className="h-14 w-24 rounded-lg border border-[#eceae2] object-contain" /> : <span className="grid h-14 w-24 place-items-center rounded-lg bg-[#f4f2ec] font-lp-body text-[11px] font-bold text-[#8a8fa3]">None yet</span>}
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <input type="file" name={name} accept="image/png,image/jpeg,image/webp" onChange={pick} className="w-full font-lp-body text-[12.5px] file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#f1efe8] file:px-3 file:py-1.5 file:font-bold" />
          {current && <label className="flex items-center gap-2 font-lp-body text-[12.5px] text-[#5b6075]"><input type="checkbox" name={removeName} className="h-3.5 w-3.5" /> Remove the current one</label>}
        </span>
      </span>
    </Field>
  );
}

export function PageSettingsForm({ college }: { college: PublicCollege }) {
  const [state, action, pending] = useActionState(savePageAction, none);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <label className="flex items-center gap-3 rounded-2xl border border-[#e0ddd2] bg-[#faf8f2] p-4 font-lp-body text-[14px] font-bold sm:col-span-2">
        <input type="checkbox" name="isPublic" defaultChecked={college.isPublic} className="h-5 w-5 accent-[#ff5701]" />
        <span>Show the public page to everyone<span className="block text-[12.5px] font-normal text-[#5b6075]">When this is off, nobody outside the college can open the page.</span></span>
      </label>
      <ImagePick name="cover" label="Cover banner" hint="A wide picture across the top of the page." maxEdge={1800} current={college.coverPath} removeName="removeCover" />
      <ImagePick name="logo" label="College logo" hint="A square logo works best." maxEdge={512} current={college.logoPath} removeName="removeLogo" />
      <Field label="Tagline" wide hint="One line under the college name."><input name="tagline" defaultValue={college.tagline ?? ""} maxLength={140} className={input} /></Field>
      <Field label="Type of college"><input name="collegeType" defaultValue={college.collegeType ?? ""} placeholder="Engineering college" maxLength={60} className={input} /></Field>
      <Field label="Established (year)"><input name="established" defaultValue={college.established ?? ""} inputMode="numeric" maxLength={4} className={input} /></Field>
      <Field label="About the college" wide><textarea name="about" defaultValue={college.about ?? ""} maxLength={2000} rows={5} className={area} /></Field>
      <Field label="Website"><input name="website" defaultValue={college.website ?? ""} placeholder="https://" maxLength={200} className={input} /></Field>
      <Field label="Address"><input name="address" defaultValue={college.address ?? ""} maxLength={200} className={input} /></Field>
      <Field label="Contact email"><input name="email" type="email" defaultValue={college.email ?? ""} maxLength={120} className={input} /></Field>
      <Field label="Contact phone"><input name="phone" defaultValue={college.phone ?? ""} maxLength={40} className={input} /></Field>
      <div className="flex flex-col gap-3 sm:col-span-2"><FormMessage state={state} /><div><button type="submit" disabled={pending} className="pp-btn primary">{pending ? "Saving…" : "Save page details"}</button></div></div>
    </form>
  );
}
