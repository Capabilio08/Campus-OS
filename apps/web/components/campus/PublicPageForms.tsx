"use client";

/* eslint-disable @next/next/no-img-element -- /_next/image is not served on this host, so pictures are plain <img> */

import { useActionState, useState } from "react";
import { Field, FormMessage } from "./Form";
import { savePageAction } from "@/app/org/campus/public/actions";
import { mediaUrl as publicUrl } from "@/lib/campus/public-media";
import { setInputFiles, shrinkImage } from "@/lib/campus/shrink-image";
import type { PublicCollege } from "@/lib/campus/public-db";
import type { FormState } from "@/lib/campus/auth";

const input = "h-11 w-full rounded-xl border border-[#e0ddd2] bg-[#fff] px-3.5 font-lp-body text-[14px] text-[#0c1020] outline-none focus:border-[#4361ee]";
const area = "w-full rounded-xl border border-[#e0ddd2] bg-[#fff] px-3.5 py-3 font-lp-body text-[14px] leading-relaxed text-[#0c1020] outline-none focus:border-[#4361ee]";
const none: FormState = {};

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
