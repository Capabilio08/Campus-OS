"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Paperclip, Send } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "./Form";
import { createPostAction, savePageAction } from "@/app/org/campus/public/actions";
import { KIND_META, POST_KINDS, type PostKind } from "@/lib/campus/public-page";
import type { PublicCollege } from "@/lib/campus/public-db";
import type { FormState } from "@/lib/campus/auth";

const input = "h-11 w-full rounded-xl border border-[#e0ddd2] bg-[#fff] px-3.5 font-lp-body text-[14px] text-[#0c1020] outline-none focus:border-[#4361ee]";
const area = "w-full rounded-xl border border-[#e0ddd2] bg-[#fff] px-3.5 py-3 font-lp-body text-[14px] leading-relaxed text-[#0c1020] outline-none focus:border-[#4361ee]";
const none: FormState = {};

export function PostComposer() {
  const [state, action, pending] = useActionState(createPostAction, none);
  const [kind, setKind] = useState<PostKind>("circular");
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);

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
        <Field label="Title" wide><input name="title" required minLength={3} maxLength={160} className={input} placeholder="A short, clear headline" /></Field>
        <Field label="Text" wide hint="Leave a blank line between paragraphs. Web links become clickable.">
          <textarea name="body" required maxLength={8000} rows={6} className={area} placeholder="Write the full notice here" />
        </Field>
        {kind === "event" && <Field label="Date and time of the event"><input type="datetime-local" name="eventOn" required className={input} /></Field>}
        <Field label="Attach a file (optional)" hint="PDF, PNG, JPEG or WebP, up to 4 MB.">
          <span className="flex h-11 items-center gap-2.5 rounded-xl border border-dashed border-[#cfcbbd] bg-[#fff] px-3.5">
            <Paperclip size={16} aria-hidden className="text-[#5b6075]" />
            <input type="file" name="attachment" accept="application/pdf,image/png,image/jpeg,image/webp" className="w-full font-lp-body text-[13px] file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-[#f1efe8] file:px-3 file:py-1.5 file:font-bold" aria-label="Attach a file" />
          </span>
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-lp-body text-[13.5px] font-semibold">
        <label className="flex items-center gap-2"><input type="checkbox" name="important" className="h-4 w-4 accent-[#ff5701]" /> Mark as important</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="pinned" className="h-4 w-4 accent-[#0c1020]" /> Pin to the top</label>
      </div>

      <FormMessage state={state} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" name="intent" value="publish" disabled={pending} className="o-btn inline-flex items-center gap-2"><Send size={15} aria-hidden />{pending ? "Posting…" : "Publish now"}</button>
        <button type="submit" name="intent" value="draft" disabled={pending} className="rounded-full border border-[#e0ddd2] bg-[#fff] px-5 py-2.5 font-lp-body text-[13.5px] font-bold text-[#0c1020] disabled:opacity-60">Save as draft</button>
      </div>
    </form>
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
      <Field label="Tagline" wide hint="One line under the college name."><input name="tagline" defaultValue={college.tagline ?? ""} maxLength={140} className={input} /></Field>
      <Field label="About" wide><textarea name="about" defaultValue={college.about ?? ""} maxLength={2000} rows={4} className={area} /></Field>
      <Field label="Website"><input name="website" defaultValue={college.website ?? ""} placeholder="https://" maxLength={200} className={input} /></Field>
      <Field label="Established (year)"><input name="established" defaultValue={college.established ?? ""} inputMode="numeric" maxLength={4} className={input} /></Field>
      <Field label="Contact email"><input name="email" type="email" defaultValue={college.email ?? ""} maxLength={120} className={input} /></Field>
      <Field label="Contact phone"><input name="phone" defaultValue={college.phone ?? ""} maxLength={40} className={input} /></Field>
      <Field label="Address" wide><input name="address" defaultValue={college.address ?? ""} maxLength={200} className={input} /></Field>
      <div className="flex flex-col gap-3 sm:col-span-2"><FormMessage state={state} /><div><SubmitButton pending={pending}>Save page details</SubmitButton></div></div>
    </form>
  );
}
