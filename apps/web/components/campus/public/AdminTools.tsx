"use client";

/* eslint-disable @next/next/no-img-element -- /_next/image is not served on this host, so pictures are plain <img> */
import { useCallback, useEffect, useRef, useState } from "react";
import { EyeOff, MoreHorizontal, Pencil, Pin, PinOff, Sparkles, Trash2, Upload, X } from "lucide-react";
import { PageSettingsForm } from "@/components/campus/PublicPageForms";
import { KIND_ICON, PostStudio } from "./PostStudio";
import { postOpAction } from "@/app/org/campus/public/actions";
import { KIND_META, type PostKind } from "@/lib/campus/public-page";
import type { PublicCollege, PublicPost } from "@/lib/campus/public-db";

export const EDIT_EVENT = "pp-edit-page";

/** One small button that runs a post action (pin, publish, delete…) for one post. */
function Op({ id, op, children, danger, tone }: { id: string; op: string; children: React.ReactNode; danger?: boolean; tone?: "primary" }) {
  return (
    <form action={postOpAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="op" value={op} />
      <button type="submit" className={tone === "primary" ? "pp-btn primary sm" : "cos-glass-item"} style={danger ? { color: "#b4141f" } : undefined}>{children}</button>
    </form>
  );
}

/** The "···" menu on a post: only the college's own admin ever sees it. */
export function PostAdminMenu({ postId, pinned, status }: { postId: string; pinned: boolean; status: "draft" | "published" }) {
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && (setOpen(false), setSure(false));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (setOpen(false), setSure(false));
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={ref} className="pp-menuwrap">
      <button type="button" className="cos-glass-btn pp-dots" data-tip="Manage this post" aria-haspopup="menu" aria-expanded={open} aria-label="Manage this post" onClick={() => { setOpen((v) => !v); setSure(false); }}><MoreHorizontal size={18} aria-hidden /></button>
      {open && (
        <div role="menu" className="cos-glass-menu pp-menu">
          {status === "published" && (pinned ? <Op id={postId} op="unpin"><PinOff size={16} aria-hidden /> Unpin from the top</Op> : <Op id={postId} op="pin"><Pin size={16} aria-hidden /> Pin to the top</Op>)}
          {status === "published" ? <Op id={postId} op="unpublish"><EyeOff size={16} aria-hidden /> Move to drafts</Op> : <Op id={postId} op="publish"><Upload size={16} aria-hidden /> Publish</Op>}
          {sure ? (
            <div className="pp-sure"><p>Delete this post for good? This cannot be undone.</p><Op id={postId} op="delete" danger><Trash2 size={16} aria-hidden /> Yes, delete it</Op></div>
          ) : (
            <button type="button" className="cos-glass-item" style={{ color: "#b4141f" }} onClick={() => setSure(true)}><Trash2 size={16} aria-hidden /> Delete</button>
          )}
        </div>
      )}
    </div>
  );
}

/** The card at the top of the feed. Colourful tiles start a post of that kind; the full creator opens right here. */
export function StartPost({ name, logoUrl, initials, followers }: { name: string; logoUrl: string | null; initials: string; followers: number }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<PostKind>("update");
  const done = useCallback(() => setOpen(false), []);
  const close = useCallback(() => setOpen(false), []);
  const begin = (k: PostKind) => { setKind(k); setOpen(true); };
  if (open) return <PostStudio key={kind} collegeName={name} initials={initials} logoUrl={logoUrl} initialKind={kind} onPosted={done} onClose={close} />;
  const tiles: PostKind[] = ["campus", "event", "achievement", "admission", "placement", "news"];
  return (
    <section className="pp-startx" aria-label="Start a post">
      <div className="pp-startx-bar" aria-hidden />
      <div className="pp-startx-head">
        <div className="pp-av">{logoUrl ? <img src={logoUrl} alt="" width={48} height={48} /> : initials}</div>
        <div>
          <strong>Share something with your followers</strong>
          <small>{followers > 0 ? `${followers.toLocaleString("en-IN")} ${followers === 1 ? "person" : "people"} will see it.` : "Photos, news, events and wins: this is your college's voice."}</small>
        </div>
      </div>
      <button type="button" className="pp-startx-input" onClick={() => begin("update")}><Sparkles size={18} aria-hidden /> What is happening at {name.split(" ")[0]}?</button>
      <div className="pp-tiles">
        {tiles.map((k) => {
          const m = KIND_META[k];
          const I = KIND_ICON[k];
          return (
            <button key={k} type="button" className="pp-tile" style={{ "--tc": m.color, "--ts": m.soft } as React.CSSProperties} onClick={() => begin(k)}>
              <span><I size={20} aria-hidden /></span>
              {k === "campus" ? "Photos" : m.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Posts that are not published yet. Only the admin sees them. */
export function DraftsPanel({ drafts }: { drafts: PublicPost[] }) {
  if (drafts.length === 0) return null;
  return (
    <details className="pp-card pp-drafts">
      <summary>Drafts <b>{drafts.length}</b><small>Only you can see these</small></summary>
      <ul>
        {drafts.map((d) => (
          <li key={d.id}>
            <span className="pp-kind" style={{ background: KIND_META[d.kind].soft, color: KIND_META[d.kind].color }}>{KIND_META[d.kind].label}</span>
            <strong>{d.title}</strong>
            <Op id={d.id} op="publish" tone="primary"><Upload size={14} aria-hidden /> Publish</Op>
            <PostAdminMenu postId={d.id} pinned={false} status="draft" />
          </li>
        ))}
      </ul>
    </details>
  );
}

/** A button that asks the page to open the edit dialog. */
export function EditPageTrigger({ variant }: { variant: "cover" | "bar" }) {
  const open = () => window.dispatchEvent(new Event(EDIT_EVENT));
  if (variant === "bar") return <button type="button" className="cos-glass-btn" data-tip="Edit page" aria-label="Edit page" onClick={open}><Pencil size={17} aria-hidden /></button>;
  return <button type="button" className="pp-coverbtn" onClick={open}><Pencil size={15} aria-hidden /> Edit cover &amp; details</button>;
}

/** The dialog for the cover, the logo and the page details. Opens from any EditPageTrigger. */
export function EditPageDialog({ college }: { college: PublicCollege }) {
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const open = () => dlg.current?.showModal();
    window.addEventListener(EDIT_EVENT, open);
    return () => window.removeEventListener(EDIT_EVENT, open);
  }, []);
  return (
    <dialog ref={dlg} className="pp-dialog" aria-label="Edit page" onClick={(e) => e.target === dlg.current && dlg.current?.close()}>
      <div className="pp-dialog-in">
        <header><h2>Edit your page</h2><button type="button" className="cos-glass-btn" data-tip="Close" aria-label="Close" onClick={() => dlg.current?.close()}><X size={18} aria-hidden /></button></header>
        <PageSettingsForm college={college} />
      </div>
    </dialog>
  );
}
