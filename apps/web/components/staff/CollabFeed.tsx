import { KIND_LABEL, STAGE_LABEL, type CollabPost } from "@/lib/staff/collab-shared";
import { EmptyState, Pill } from "@/components/org/ui";
import { JoinButton, RemovePost } from "./CollabForms";
import { Avatar } from "./Avatar";

const dt = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const part = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString("en-IN", { ...o, timeZone: "Asia/Kolkata" });

export function CollabCard({ p, canTakeDown, canJoin }: { p: CollabPost; canTakeDown: boolean; canJoin: boolean }) {
  return (
    <article className="o-card p-5">
      <header className="flex items-start gap-3">
        <Avatar name={p.authorName} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-lp-body text-[13.5px] font-bold text-app-charcoal">{p.mine ? "You" : p.authorName}</p>
          <p className="font-lp-body text-[12px] text-app-muted">{dt(p.createdAt)}</p>
        </div>
        <Pill tone="info">{p.stage ? STAGE_LABEL[p.stage] : KIND_LABEL[p.kind]}</Pill>
      </header>
      <div className="mt-3 flex gap-3">
        {p.sessionAt && (
          <p className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-[var(--m-accent-soft)] font-lp-body text-[var(--m-accent-ink)]">
            <span className="text-[20px] font-black leading-none">{part(p.sessionAt, { day: "numeric" })}</span>
            <span className="text-[11px] font-bold">{part(p.sessionAt, { month: "short" })}</span>
          </p>
        )}
        <div className="min-w-0">
          <h3 className="font-lp-body text-[16px] font-bold leading-snug text-app-charcoal">{p.title}</h3>
          {p.sessionAt && <p className="mt-0.5 font-lp-body text-[12.5px] font-bold text-app-muted">{dt(p.sessionAt)}</p>}
          <p className="mt-1 max-w-[70ch] whitespace-pre-line font-lp-body text-[13.5px] leading-relaxed text-app-muted">{p.body}</p>
          {p.link && <a href={p.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block break-all font-lp-body text-[13px] underline">{p.link}</a>}
        </div>
      </div>
      {p.joinedNames.length > 0 && (
        <p className="mt-3 flex items-center gap-2 font-lp-body text-[12.5px] text-app-muted">
          <span className="flex -space-x-2">{p.joinedNames.slice(0, 4).map((n, i) => <Avatar key={i} name={n} size={26} />)}</span>
          {p.joinedNames.length} {p.kind === "session" ? "joining" : "interested"}: {p.joinedNames.slice(0, 3).join(", ")}
        </p>
      )}
      {((canJoin && !p.mine && p.kind !== "note") || p.mine || canTakeDown) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {canJoin && !p.mine && p.kind !== "note" && <JoinButton id={p.id} joined={p.joined} kind={p.kind} />}
          {(p.mine || canTakeDown) && <RemovePost id={p.id} label={p.mine ? "Delete" : "Take down"} />}
        </div>
      )}
    </article>
  );
}

export function CollabFeed({ posts, canTakeDown, canJoin, emptyTitle, emptyBody }: { posts: CollabPost[]; canTakeDown: boolean; canJoin: boolean; emptyTitle: string; emptyBody: string }) {
  if (posts.length === 0) return <EmptyState title={emptyTitle} body={emptyBody} />;
  return (
    <ul className="space-y-3">
      {posts.map((p) => <li key={p.id}><CollabCard p={p} canTakeDown={canTakeDown} canJoin={canJoin} /></li>)}
    </ul>
  );
}
