import { toggleClubAction, toggleEventAction } from "@/app/(app)/services/campus-life-actions";
import { ScholarshipForm } from "./CampusLifeForms";

export interface ClubItem { id: string; name: string; category: string; description: string | null; members: number; joined: boolean }
export interface EventItem { id: string; title: string; on: string; venue: string | null; going: number; mine: boolean; club: string | null }
export interface ScholarItem { id: string; scheme: string; provider: string | null; amount: number; status: string }
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const TONE: Record<string, string> = { applied: "bg-amber-100 text-amber-800", verified: "bg-blue-100 text-blue-800", sanctioned: "bg-green-100 text-green-800", disbursed: "bg-green-100 text-green-800", rejected: "bg-red-100 text-red-800" };
const btn = (on: boolean) => `rounded-full px-4 py-1.5 text-[12.5px] font-semibold ${on ? "border border-app-border bg-[#fff] text-app-charcoal" : "bg-[#0c1020] text-[#fff]"}`;

export function CampusLifePanel({ clubs, events, scholarships }: { clubs: ClubItem[]; events: EventItem[]; scholarships: ScholarItem[] }) {
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3"><h2 className="font-lp-display text-[20px] font-semibold text-[var(--m-ink)]">Events coming up</h2>
        {events.length === 0 ? <p className="rounded-2xl border border-dashed border-app-border bg-[#fff] px-6 py-8 text-center text-[13px] text-app-muted">No event is scheduled.</p> : (
          <div className="grid gap-3 md:grid-cols-2">{events.map((e) => (
            <article key={e.id} className="flex items-center gap-3 rounded-2xl border border-app-border bg-[#fff] p-4">
              <div className="flex-1"><h3 className="text-[14.5px] font-semibold text-app-charcoal">{e.title}</h3><p className="text-[12.5px] text-app-muted">{e.on}{e.venue ? ` · ${e.venue}` : ""}{e.club ? ` · ${e.club}` : ""} · {e.going} going</p></div>
              <form action={toggleEventAction}><input type="hidden" name="id" value={e.id} /><button className={btn(e.mine)}>{e.mine ? "Going ✓" : "I'm interested"}</button></form>
            </article>))}</div>)}</section>
      <section className="flex flex-col gap-3"><h2 className="font-lp-display text-[20px] font-semibold text-[var(--m-ink)]">Clubs, sports and NSS</h2>
        {clubs.length === 0 ? <p className="rounded-2xl border border-dashed border-app-border bg-[#fff] px-6 py-8 text-center text-[13px] text-app-muted">No club is registered yet.</p> : (
          <div className="grid gap-3 md:grid-cols-2">{clubs.map((c) => (
            <article key={c.id} className="flex items-center gap-3 rounded-2xl border border-app-border bg-[#fff] p-4">
              <div className="flex-1"><h3 className="text-[14.5px] font-semibold text-app-charcoal">{c.name}</h3><p className="text-[12.5px] text-app-muted">{pretty(c.category)} · {c.members} member{c.members === 1 ? "" : "s"}</p>{c.description && <p className="mt-1 text-[12.5px] text-app-muted">{c.description}</p>}</div>
              <form action={toggleClubAction}><input type="hidden" name="id" value={c.id} /><button className={btn(c.joined)}>{c.joined ? "Joined ✓" : "Join"}</button></form>
            </article>))}</div>)}</section>
      <section className="flex flex-col gap-3"><h2 className="font-lp-display text-[20px] font-semibold text-[var(--m-ink)]">Scholarships</h2>
        <ScholarshipForm />
        {scholarships.length > 0 && <div className="grid gap-3 md:grid-cols-2">{scholarships.map((s) => (
          <article key={s.id} className="flex items-center justify-between gap-2 rounded-2xl border border-app-border bg-[#fff] p-4"><div><h3 className="text-[14.5px] font-semibold text-app-charcoal">{s.scheme}</h3><p className="text-[12.5px] text-app-muted">{s.provider ?? "Provider not set"}{s.amount ? ` · ₹${s.amount.toLocaleString("en-IN")}` : ""}</p></div><span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TONE[s.status] ?? ""}`}>{pretty(s.status)}</span></article>))}</div>}</section>
    </div>
  );
}
