"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Clock, ImagePlus, PenLine, Plus, Sparkles } from "lucide-react";
import { FilePick } from "./FilePick";
import type { FormState } from "@/lib/campus/auth";
import { storyAction } from "@/app/me/actions";
import { FormMessage } from "../Form";

const TONES = ["sky", "peach", "mint", "lilac", "sand", "ink"] as const;

/** One card for everything you share: your story rings on top, then Post or Story in the same box. */
export function CreateCard({ name, initials, color, rings, post, readOnly }: { name: string; initials: string; color: string; rings: ReactNode; post: ReactNode; readOnly?: boolean }) {
  const [mode, setMode] = useState<"post" | "story">("post");
  return (
    <section className="cc" aria-label="Create">
      <div className="cc-rings">
        {!readOnly && (
          <button type="button" className="cc-me" onClick={() => setMode("story")} aria-label="Add to your story">
            <span style={{ background: color }}>{initials}</span><i><Plus size={13} aria-hidden /></i><small>Your story</small>
          </button>
        )}
        {rings}
      </div>
      {readOnly ? null : (
        <>
          <div className="cc-tabs" role="tablist" aria-label="What would you like to share?">
            <button type="button" role="tab" aria-selected={mode === "post"} onClick={() => setMode("post")}><PenLine size={15} aria-hidden /> Post</button>
            <button type="button" role="tab" aria-selected={mode === "story"} onClick={() => setMode("story")}><Sparkles size={15} aria-hidden /> Story <em><Clock size={11} aria-hidden /> 24h</em></button>
          </div>
          <div className="cc-body">{mode === "post" ? post : <StoryForm />}</div>
        </>
      )}
    </section>
  );
}

function StoryForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(storyAction, {});
  const [text, setText] = useState("");
  const [tone, setTone] = useState<(typeof TONES)[number]>("sky");
  const [photo, setPhoto] = useState<string | null>(null);
  return (
    <form action={action} className="cc-story" onSubmit={() => setTimeout(() => setText(""), 50)}>
      <div className={`cc-canvas st-${tone}`} aria-hidden={!text} style={photo ? { backgroundImage: `linear-gradient(180deg, rgba(12,16,32,.05), rgba(12,16,32,.55)), url(${photo})`, backgroundSize: "cover", backgroundPosition: "center", color: "#fff" } : undefined}><p>{text || "Type something that will last 24 hours…"}</p><small>Disappears in 24 hours</small></div>
      <div className="cc-controls">
        <textarea name="body" aria-label="Your story" rows={3} maxLength={280} required value={text} onChange={(e) => setText(e.target.value)} placeholder="What’s happening today?" className="o-input" />
        <FilePick name="photo" accept="image/png,image/jpeg,image/webp" label="Add a photo" icon={<ImagePlus size={16} aria-hidden />} onPick={(f) => setPhoto(f ? URL.createObjectURL(f) : null)} />
        <fieldset className="cc-tones" aria-label="Background colour">{TONES.map((t) => <label key={t}><input type="radio" name="tone" value={t} checked={tone === t} onChange={() => setTone(t)} /><span className={`st-${t}`} /></label>)}</fieldset>
        <div className="flex items-center gap-3"><small className="text-[12px] text-[var(--m-muted)]">{280 - text.length} left</small><button type="submit" disabled={pending} className="o-btn ml-auto">{pending ? "Sharing…" : "Share story"}</button></div>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
