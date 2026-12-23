"use client";

/* eslint-disable @next/next/no-img-element -- /_next/image is not served on this host, so pictures are plain <img> */
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarPlus, EyeOff, ImagePlus, MoreHorizontal, Pencil, Pin, PinOff, Trash2, Trophy, Upload, X } from "lucide-react";
import { PageSettingsForm, PostComposer } from "@/components/campus/PublicPageForms";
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

/** The box at the top of the feed: "Start a post" opens the full composer right there. */
export function StartPost({ name, logoUrl, initials }: { name: string; logoUrl: string | null; initials: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<PostKind>("update");
  const done = useCallback(() => setOpen(false), []);
  const begin = (k: PostKind) => { setKind(k); setOpen(true); };
  if (open) {
    return (
      <section className="pp-card pp-compose" aria-label="Create a post">
        <header><h2>Create a post</h2><button type="button" className="cos-glass-btn" data-tip="Close" aria-label="Close" onClick={() => setOpen(false)}><X size={18} aria-hidden /></button></header>
        <PostComposer key={kind} initialKind={kind} onPosted={done} />
      </section>
    );
  }
  return (
    <section className="pp-card pp-start" aria-label="Start a post">
      <div className="pp-start-row">
        <div className="pp-av">{logoUrl ? <img src={logoUrl} alt="" width={48} height={48} /> : initials}</div>
        <button type="button" className="pp-start-input" onClick={() => begin("update")}>Share something with your followers, {name.split(" ")[0]}…</button>
      </div>
      <div className="pp-start-quick">
        <button type="button" onClick={() => begin("campus")}><ImagePlus size={17} style={{ color: "#1098ad" }} aria-hidden /> Photos</button>
        <button type="button" onClick={() => begin("event")}><CalendarPlus size={17} style={{ color: "#d6336c" }} aria-hidden /> Event</button>
        <button type="button" onClick={() => begin("achievement")}><Trophy size={17} style={{ color: "#d9480f" }} aria-hidden /> Achievement</button>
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
