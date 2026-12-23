"use client";

/* eslint-disable @next/next/no-img-element -- /_next/image is not served on this host, so pictures are plain <img> */
import { useActionState, useEffect, useRef, useState } from "react";
import { Briefcase, Camera, CalendarDays, FileText, GraduationCap, Heart, ImagePlus, Lightbulb, MessageSquareText, Newspaper, Pin, Send, Sparkles, Trophy, X, type LucideIcon } from "lucide-react";
import { FormMessage } from "@/components/campus/Form";
import { createPostAction } from "@/app/org/campus/public/actions";
import { KIND_META, MAX_IMAGES, POST_KINDS, type PostKind } from "@/lib/campus/public-page";
import { setInputFiles, shrinkImage } from "@/lib/campus/shrink-image";
import type { FormState } from "@/lib/campus/auth";

export const KIND_ICON: Record<PostKind, LucideIcon> = {
  update: Sparkles, news: Newspaper, achievement: Trophy, event: CalendarDays, admission: GraduationCap, placement: Briefcase, campus: Camera, insight: Lightbulb,
};
const none: FormState = {};

/** The post creator: pick a kind (each has its own colour), write, add photos, and watch a live preview of the post as followers will see it. */
export function PostStudio({ collegeName, initials, logoUrl, initialKind, onPosted, onClose }: { collegeName: string; initials: string; logoUrl: string | null; initialKind: PostKind; onPosted: () => void; onClose: () => void }) {
  const [state, action, pending] = useActionState(createPostAction, none);
  const [kind, setKind] = useState<PostKind>(initialKind);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [eventOn, setEventOn] = useState("");
  const [pinned, setPinned] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [pdfName, setPdfName] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const photos = useRef<HTMLInputElement>(null);
  const live = useRef<string[]>([]);
  const meta = KIND_META[kind];
  const Icon = KIND_ICON[kind];

  useEffect(() => { if (state.ok) onPosted(); }, [state, onPosted]);
  useEffect(() => () => live.current.forEach((u) => URL.revokeObjectURL(u)), []);

  /** Shrinks new photos in the browser (so they fit the upload limit), keeps up to six, and hands them to the form. */
  async function addPhotos(list: FileList | File[]) {
    const incoming = Array.from(list).filter((f) => f.type.startsWith("image/")).slice(0, MAX_IMAGES - files.length);
    if (incoming.length === 0) return;
    setBusy(true);
    const small = await Promise.all(incoming.map((f) => shrinkImage(f, { maxEdge: 1600 })));
    commit([...files, ...small].slice(0, MAX_IMAGES));
    setBusy(false);
  }
  function commit(next: File[]) {
    live.current.forEach((u) => URL.revokeObjectURL(u));
    live.current = next.map((f) => URL.createObjectURL(f));
    setFiles(next);
    setPreviews(live.current);
    if (photos.current) setInputFiles(photos.current, next);
  }

  const shown = previews.slice(0, 4);
  const when = kind === "event" && eventOn ? new Date(eventOn).toLocaleString("en-IN", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }) : null;

  return (
    <section className="pp-studio" style={{ "--kc": meta.color, "--ks": meta.soft } as React.CSSProperties} aria-label="Create a post">
      <header className="pp-studio-head">
        <div className="pp-studio-title"><span className="pp-studio-ic"><Icon size={22} aria-hidden /></span><div><h2>Create a post</h2><p>{meta.hint}</p></div></div>
        <button type="button" className="pp-studio-x" onClick={onClose} aria-label="Close" data-tip="Close"><X size={18} aria-hidden /></button>
      </header>

      <form action={action} className="pp-studio-form">
        <div className="pp-studio-body">
          <div className="pp-studio-main">
            <input type="hidden" name="kind" value={kind} />
            <div className="pp-kindgrid" role="radiogroup" aria-label="Kind of post">
              {POST_KINDS.map((k) => {
                const m = KIND_META[k];
                const I = KIND_ICON[k];
                const on = k === kind;
                return (
                  <button key={k} type="button" role="radio" aria-checked={on} className={`pp-kindtile${on ? " on" : ""}`} style={{ "--tc": m.color, "--ts": m.soft } as React.CSSProperties} onClick={() => setKind(k)}>
                    <span><I size={18} aria-hidden /></span>{m.label}
                  </button>
                );
              })}
            </div>

            <label className="pp-field">
              <input name="title" required minLength={3} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} className="pp-title-input" placeholder="Write a headline people will stop for" />
              <small>{title.length}/160</small>
            </label>

            <label className="pp-field">
              <textarea name="body" required maxLength={8000} rows={6} value={body} onChange={(e) => setBody(e.target.value)} className="pp-body-input" placeholder="Tell the story: who, what, when and why it matters. Leave a blank line between paragraphs." />
              <small>{body.length.toLocaleString("en-IN")}/8,000</small>
            </label>

            {kind === "event" && (
              <label className="pp-eventfield"><CalendarDays size={18} aria-hidden /> <span>When is it?</span>
                <input type="datetime-local" name="eventOn" required value={eventOn} onChange={(e) => setEventOn(e.target.value)} />
              </label>
            )}

            <div
              className={`pp-drop${over ? " over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); void addPhotos(e.dataTransfer.files); }}
            >
              <label className="pp-drop-label">
                <span className="pp-drop-ic"><ImagePlus size={24} aria-hidden /></span>
                <strong>{busy ? "Preparing your photos…" : files.length ? `Add more photos (${files.length} of ${MAX_IMAGES})` : "Add photos"}</strong>
                <small>Drag them here or browse. Up to {MAX_IMAGES}. They are shrunk for you.</small>
                <input ref={photos} type="file" name="photos" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void addPhotos(e.target.files ?? [])} />
              </label>
              {previews.length > 0 && (
                <ul className="pp-thumbs">
                  {previews.map((u, i) => (
                    <li key={u} className="pp-thumb">
                      <img src={u} alt="" />
                      {i === 0 && <em>Cover</em>}
                      <button type="button" aria-label="Remove this photo" onClick={() => commit(files.filter((_, j) => j !== i))}><X size={13} aria-hidden /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <label className="pp-pdf"><FileText size={17} aria-hidden /> <span>{pdfName || "Attach a brochure (PDF, optional)"}</span>
              <input type="file" name="attachment" accept="application/pdf" className="sr-only" onChange={(e) => setPdfName(e.target.files?.[0]?.name ?? "")} />
            </label>
          </div>

          <aside className="pp-preview" aria-label="Live preview">
            <p className="pp-preview-label">Live preview</p>
            <article className="pp-post pp-preview-card">
              <div className="pp-ph">
                <div className="pp-av">{logoUrl ? <img src={logoUrl} alt="" width={48} height={48} /> : initials}</div>
                <div className="pp-who"><strong>{collegeName}</strong><small>just now</small></div>
                <span className="pp-kind" style={{ background: meta.soft, color: meta.color }}>{meta.label}</span>
              </div>
              {title ? <h3>{title}</h3> : <div className="pp-ghost pp-ghost-title" />}
              {body ? <p className="pp-text">{body}</p> : <><div className="pp-ghost" /><div className="pp-ghost short" /></>}
              {when && <div className="pp-when"><CalendarDays size={15} aria-hidden /> {when}</div>}
              {shown.length > 0 && <div className={`pp-imgs n${shown.length}`}>{shown.map((u) => <a key={u}><img src={u} alt="" /></a>)}</div>}
              <div className="pp-foot"><span className="pp-act"><Heart size={18} aria-hidden /> Like</span><span className="pp-act"><MessageSquareText size={18} aria-hidden /> Open &amp; share</span></div>
            </article>
          </aside>
        </div>

        <FormMessage state={state} />

        <footer className="pp-studio-foot">
          <label className="pp-switch">
            <input type="checkbox" name="pinned" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
            <i aria-hidden />
            <span><Pin size={14} aria-hidden /> Pin to the top</span>
          </label>
          <div className="pp-studio-actions">
            <button type="submit" name="intent" value="draft" disabled={pending || busy} className="pp-btn">Save as draft</button>
            <button type="submit" name="intent" value="publish" disabled={pending || busy} className="pp-btn primary big"><Send size={16} aria-hidden />{pending ? "Posting…" : "Post to the page"}</button>
          </div>
        </footer>
      </form>
    </section>
  );
}
