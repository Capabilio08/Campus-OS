import Link from "next/link";
import { Check, Clock } from "lucide-react";
import { classesOnDate, type DayClass } from "@/lib/campus/teaching";
import { istNow, istToday } from "@/lib/campus/teaching-time";

const state = (c: DayClass, now: string) => c.taken ? "done" : c.ends && c.ends < now ? "missed" : c.starts && c.starts <= now ? "now" : "next";

/** Every class on today's timetable and whether its attendance has been taken, live from what teachers submit. */
export async function LiveClasses({ collegeId, departmentId, title, takeHref }: { collegeId: string; departmentId?: string | null; title: string; takeHref?: (c: DayClass) => string }) {
  const [date, now] = [istToday(), istNow()];
  const classes = await classesOnDate(collegeId, date, departmentId);
  const taken = classes.filter((c) => c.taken).length, missed = classes.filter((c) => state(c, now) === "missed").length;
  const pres = classes.reduce((a, c) => a + c.present, 0), tot = classes.reduce((a, c) => a + c.total, 0);
  const due = classes.filter((c) => c.starts && c.starts <= now).length;
  return (
    <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-lp-display text-[17px] font-bold">{title}</h2><p className="text-[12.5px] text-[var(--m-muted)]">{new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} · updates as teachers submit</p></div>
        <div className="flex gap-5 text-center"><div><b className="font-lp-display text-[22px]">{taken}<small className="text-[13px] text-[var(--m-muted)]"> / {due}</small></b><small className="block text-[11.5px] text-[var(--m-muted)]">taken of classes due</small></div>
          <div><b className={`font-lp-display text-[22px] ${missed ? "text-[#b4141f]" : ""}`}>{missed}</b><small className="block text-[11.5px] text-[var(--m-muted)]">not taken</small></div>
          <div><b className="font-lp-display text-[22px]">{tot ? Math.round((100 * pres) / tot) : "—"}{tot ? "%" : ""}</b><small className="block text-[11.5px] text-[var(--m-muted)]">present so far</small></div></div></div>
      {classes.length === 0 ? <p className="mt-4 text-[13.5px] text-[var(--m-muted)]">No classes on the timetable today.</p> : (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{classes.map((c) => { const st = state(c, now); const tone = { done: "bg-[#e8f6ee] border-[#bfe3cd]", missed: "bg-[#fde8ea] border-[#f4b8be]", now: "bg-[#fff0e4] border-[#ffc999]", next: "bg-[#faf9f5] border-[var(--m-rule)]" }[st]; const body = (
          <><span className="flex items-center justify-between text-[12px] font-bold"><span>P{c.period}{c.starts ? ` · ${c.starts}` : ""}</span><span className="flex items-center gap-1">{st === "done" ? <><Check size={13} aria-hidden /> {c.present}/{c.total}</> : st === "missed" ? "Not taken" : st === "now" ? <><Clock size={13} aria-hidden /> Now</> : "Later"}</span></span>
            <b className="block text-[13.5px]">{c.code} · {c.title}</b><small className="block text-[12px] text-[var(--m-muted)]">{c.label}{!departmentId && c.department ? ` · ${c.department}` : ""}</small><small className="block text-[12px]">{c.teacher ?? "No teacher"}{c.covered ? " (covering)" : ""}</small></>);
          return <li key={`${c.offeringId}-${c.period}`}>{takeHref ? <Link href={takeHref(c)} className={`block rounded-xl border p-3 ${tone}`}>{body}</Link> : <div className={`rounded-xl border p-3 ${tone}`}>{body}</div>}</li>; })}</ul>)}
    </section>
  );
}
