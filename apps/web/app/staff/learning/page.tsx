import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Check, Lock } from "lucide-react";
import { orgPageContext } from "@/lib/org/page";
import { untyped } from "@/lib/org/db";
import { loadSettings } from "@/lib/staff/module-assessment";
import { isTrackModuleOpen, loadPassedTrackModules } from "@/lib/staff/track-modules";
import { skillsOf, suggestTrack, tracksFor } from "@/lib/staff/tracks";
import { loadLearningRecord } from "@/lib/staff/history";
import { dayInIndia } from "@/lib/staff/activity-shared";
import { NOT_SET_UP, isMissingTable } from "@/lib/staff/route";

export const metadata: Metadata = { title: "Learning — Capabilio Staff" };

/** One colour per track line, in map order. */
const LINES = ["#1f7a63", "#3b4cb8", "#a8480a", "#7a2f6b", "#0f6a73"];
const short = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const line = (i: number) => ({ "--line": LINES[i % LINES.length] }) as CSSProperties;
const lastDays = (n: number) => Array.from({ length: n }, (_, i) => dayInIndia(new Date(Date.now() - (n - 1 - i) * 86_400_000)));

export default async function StaffLearningPage() {
  const { ctx, service } = await orgPageContext();
  const tracks = tracksFor(ctx.branch);
  const [passed, settings, record, probe] = await Promise.all([loadPassedTrackModules(service, ctx.membershipId), loadSettings(service, ctx.institutionId), loadLearningRecord(service, ctx.membershipId), untyped(service).from("staff_track_attempts").select("id").order("id").limit(1)]);
  const suggested = suggestTrack(tracks, passed);
  const next = suggested?.modules.find((m) => !passed.has(m.key));
  const nextLine = Math.max(0, tracks.findIndex((t) => t.key === suggested?.key));
  const skills = skillsOf(tracks, passed);
  const total = tracks.reduce((n, t) => n + t.modules.length, 0);
  const done = tracks.reduce((n, t) => n + t.modules.filter((m) => passed.has(m.key)).length, 0);
  const days = lastDays(30);
  const peak = Math.max(1, ...days.map((d) => record.byDay[d] ?? 0));

  return (
    <div className="space-y-6">
      {isMissingTable(probe.error) && <p className="st-sheet p-5 text-[14px] text-[var(--m-muted)]">{NOT_SET_UP}</p>}

      <header className="st-night grid grid-cols-[minmax(0,1fr)] gap-6 rounded-3xl p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <h1 className="st-serif text-[34px] font-semibold leading-[1.1] sm:text-[40px]">Your learning map</h1>
          <p className="mt-2 max-w-[60ch] text-[14px] leading-relaxed opacity-80">Beyond the syllabus in {ctx.branch ?? "your field"}. Score {settings.passPercent}% at a stop to open the next one.</p>
          {next && (
            <div className="mt-6 flex flex-wrap items-center gap-4" style={line(nextLine)}>
              <Link href={`/staff/learning/${next.key}`} className="rounded-full bg-[#fff] px-6 py-3 text-[14px] font-extrabold text-[#0f1f1b] transition-transform hover:-translate-y-0.5 motion-reduce:transition-none">
                {passed.size ? "Continue" : "Start"}: {next.title}
              </Link>
              <span className="text-[13px] opacity-75">{suggested!.why}</span>
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-5">
          <div className="st-ring" style={{ "--p": total ? done / total : 0 } as CSSProperties} role="img" aria-label={`${done} of ${total} modules passed`}>
            <span className="st-serif text-[28px] font-semibold">{done}<span className="text-[15px] opacity-70">/{total}</span></span>
          </div>
          <div>
            <div className="flex h-14 items-end gap-[3px]" role="img" aria-label={`${record.minutes30} active minutes over 30 days`}>
              {days.map((d) => <span key={d} title={`${short(d)}: ${record.byDay[d] ?? 0} min`} className="w-[6px] rounded-sm bg-[#8fe0c4]" style={{ height: `${8 + ((record.byDay[d] ?? 0) / peak) * 92}%`, opacity: record.byDay[d] ? 1 : 0.22 }} />)}
            </div>
            <p className="mt-2 text-[12.5px] opacity-80">{record.minutes7} min this week, {record.activeDays30} active days in 30</p>
          </div>
        </div>
      </header>

      <section aria-label="Tracks" className="st-sheet divide-y divide-[var(--m-rule)]!">
        {tracks.map((t, ti) => {
          const got = t.modules.filter((m) => passed.has(m.key)).length;
          return (
            <div key={t.key} className="grid gap-4 p-5 lg:grid-cols-[240px_1fr] lg:items-center" style={line(ti)}>
              <div>
                <h2 className="flex items-start gap-2 text-[15.5px] font-extrabold leading-snug">
                  <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-[var(--line)]" aria-hidden />
                  {t.title}
                </h2>
                <p className="mt-1 pl-5 text-[12.5px] text-[var(--m-muted)]">{got} of {t.modules.length} stops</p>
              </div>
              <ol className="st-route">
                {t.modules.map((m, i) => {
                  const isDone = passed.has(m.key);
                  const open = isTrackModuleOpen(t, passed, m.key);
                  const here = next?.key === m.key;
                  const state = isDone ? "done" : open ? "open" : "locked";
                  const body = (
                    <>
                      <span className="st-stop" data-state={state} data-here={here || undefined} aria-hidden>{isDone ? <Check size={15} /> : open ? i + 1 : <Lock size={12} />}</span>
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-bold leading-snug">{m.title}</span>
                        <span className="mt-1 flex flex-wrap gap-1">{m.skills.map((s) => <span key={s} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${isDone ? "bg-[var(--line)] text-[#fff]" : "bg-[var(--m-ground)] text-[var(--m-muted)]"}`}>{s}</span>)}</span>
                        <span className="sr-only">{isDone ? "Passed" : open ? "Open" : "Locked until the stop before is passed"}</span>
                      </span>
                    </>
                  );
                  return (
                    <li key={m.key} data-state={state}>
                      {open || isDone ? <Link href={`/staff/learning/${m.key}`} className="st-station hover:bg-[var(--m-ground)]">{body}</Link> : <div className="st-station opacity-60">{body}</div>}
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <section className="st-sheet p-6">
          <h2 className="st-serif text-[20px] font-semibold">Scores</h2>
          {record.history.length === 0 ? <p className="mt-2 text-[14px] text-[var(--m-muted)]">Your subject checks and module assessments appear here as bars, newest first.</p> : (
            <ul className="mt-4 space-y-3">
              {record.history.slice(0, 20).map((h, i) => (
                <li key={`${h.at}-${i}`} className="grid grid-cols-[52px_1fr_auto] items-center gap-3 text-[13px]">
                  <span className="text-[var(--m-muted)]">{short(h.at)}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{h.what}: {h.detail}</span>
                    <span className="mt-1 block h-2 overflow-hidden rounded-full bg-[var(--m-ground)]"><span className={`block h-full rounded-full ${h.passed === false ? "bg-[var(--app-warning)]" : "bg-[var(--m-accent)]"}`} style={{ width: `${h.score ?? 0}%` }} /></span>
                  </span>
                  <span className="text-right font-extrabold tabular-nums">{h.score === null ? "–" : `${Math.round(h.score)}%`}<span className="block text-[11px] font-semibold text-[var(--m-muted)]">{h.passed === null ? "Recorded" : h.passed ? "Passed" : "Not passed"}</span></span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="st-sheet p-6">
          <h2 className="st-serif text-[20px] font-semibold">Skills</h2>
          <p className="mt-1 text-[13px] text-[var(--m-muted)]">{skills.gained.length} gained, {skills.toGain.length} ahead of you</p>
          {skills.gained.length > 0 && <ul className="mt-3 flex flex-wrap gap-1.5">{skills.gained.map((s) => <li key={s} className="rounded-full bg-[var(--m-accent-soft)] px-3 py-1 text-[12.5px] font-semibold text-[var(--m-accent-ink)]">{s}</li>)}</ul>}
          <p className="mt-4 border-t border-[var(--m-rule)] pt-4 text-[12.5px] leading-relaxed text-[var(--m-muted)]">What is recorded: your assessments, and minutes on learning pages while you are using them. Not login times. Your principal and college management see totals and results; your HOD sees department totals only. Help for this term&apos;s subjects is in <Link href="/staff" className="underline">My subjects</Link>.</p>
        </aside>
      </div>
    </div>
  );
}
