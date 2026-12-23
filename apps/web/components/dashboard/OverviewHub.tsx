import Link from "next/link";
import { ArrowRight, Swords } from "lucide-react";
import { JOB_READY_AT, MILESTONES, type Overview, type OverviewSkill } from "@/lib/dashboard/overview";
import type { ReactNode } from "react";
import { Panel } from "@/components/dashboard/transit/Panel";

/** One skill as a route: the fill is the score, the black mark is what the role asks for. */
function SkillTrack({ skill, color }: { skill: OverviewSkill; color: string }) {
  const score = skill.score ?? 0;
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[14px] font-bold text-[var(--m-ink)]" title={skill.name}>{skill.name}</span>
        <span className="font-lp-display text-[20px] font-bold text-[var(--m-ink)]">{skill.score ?? "–"}<span className="text-[12px] text-[var(--m-muted)]">/100</span></span>
      </div>
      <div className="relative mt-1.5 h-3 rounded-full bg-[var(--m-rule)]" role="img" aria-label={`${skill.name}: ${score} of 100, role needs ${skill.target}`}>
        <div className="h-full rounded-full" style={{ width: `${score}%`, background: color }} />
        <span aria-hidden className="absolute -top-1 h-5 w-1 -translate-x-1/2 rounded bg-[var(--m-ink)]" style={{ left: `${Math.min(100, skill.target)}%` }} />
      </div>
      <p className="mt-1 text-[12px] text-[var(--m-muted)]">{skill.gap ? `${skill.gap} points short of the ${skill.target} your role needs` : `Meets the ${skill.target} your role needs`}</p>
    </li>
  );
}

function ReadyLine({ o }: { o: Overview }) {
  const pct = Math.min(100, (o.readiness / JOB_READY_AT) * 100);
  return (
    <Panel id="ready" code="J" color="var(--m-accent)" title={o.jobReady ? "You've reached job-ready" : `${o.readiness}% proven for ${o.roleName}`} explain={`Only work you passed counts here. Your sign-up assessment screens you at ${o.screened}%, which is a starting point, not proof. Job-ready is ${JOB_READY_AT}% with every critical skill met.`}>
      <div className="mx-3 mt-8">
        <div className="relative h-3 rounded-full bg-[var(--m-rule)]" role="img" aria-label={`Proven readiness ${o.readiness} percent; job-ready at ${JOB_READY_AT} percent`}>
          <div className="h-full rounded-full bg-[var(--m-accent)]" style={{ width: `${pct}%` }} />
          {MILESTONES.map((m) => <span key={m.at} aria-hidden className={`absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 bg-white ${o.readiness >= m.at ? "border-[var(--m-accent)]!" : "border-[var(--m-soft)]!"}`} style={{ left: `${(m.at / JOB_READY_AT) * 100}%` }} />)}
          <span aria-hidden className="absolute -top-8 -translate-x-1/2 whitespace-nowrap rounded-md bg-[var(--m-ink)] px-2 py-0.5 text-[11px] font-bold text-white" style={{ left: `${pct}%` }}>You</span>
        </div>
      </div>
      <ol className="mt-4 grid grid-cols-4 gap-2 text-center text-[11.5px] text-[var(--m-muted)]">
        {MILESTONES.map((m) => <li key={m.at} className={o.readiness >= m.at ? "font-bold text-[var(--m-ink)]" : ""}>{m.label}<span className="block">{m.at}%</span></li>)}
      </ol>
      {o.missingCritical.length > 0 && <p className="mt-4 text-[13px] text-[var(--m-ink)]"><strong>Still to prove (critical):</strong> {o.missingCritical.slice(0, 4).join(", ")}</p>}
    </Panel>
  );
}

export function OverviewHub({ o, path, arena, vaultCount }: { o: Overview; path: ReactNode; arena: ReactNode; vaultCount: number }) {
  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="next" className="flex flex-col gap-4 rounded-3xl bg-[var(--m-accent-soft)] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <p className="text-[12px] font-bold text-[var(--m-accent-ink)]">Your next stop</p>
          <h2 id="next" className="font-lp-display text-[24px] font-bold leading-tight text-[var(--m-ink)]">{o.next ? (o.next.reason === "gap" ? `Prove ${o.next.name} in Arena` : `Measure ${o.next.name}`) : "You're on target everywhere we can measure"}</h2>
          <p className="mt-1 max-w-[65ch] text-[13.5px] text-[var(--m-ink)]">{!o.next ? "Keep adding proof in Arena." : o.next.reason === "gap" ? `You are at ${o.next.score}; ${o.roleName} roles ask for ${o.next.target}. This is your most important gap.` : `It matters a lot for ${o.roleName} and nothing has measured it yet.`}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link href="/arena" className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-ink)] px-5 py-2.5 text-[13px] font-bold text-white"><Swords size={14} aria-hidden />Start in Arena</Link>
          <Link href="/skillstudio" className="inline-flex items-center rounded-full border-2 border-[var(--m-ink)]! px-5 py-2 text-[13px] font-bold text-[var(--m-ink)]">Learn it first</Link>
        </div>
      </section>

      {path}
      <ReadyLine o={o} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Panel id="strong" code="S" color="#0d7a45" title="Strongest skills" explain="Your express lines: where you score highest today.">
          {o.strengths.length ? <ul className="mt-5 flex flex-col gap-4">{o.strengths.map((s) => <SkillTrack key={s.name} skill={s} color="#0d7a45" />)}</ul> : <p className="mt-4 text-[13.5px] text-[var(--m-muted)]">Nothing measured yet. Your first Arena task starts building this.</p>}
        </Panel>
        <Panel id="weak" code="W" color="#c2410c" title="Weakest skills" explain="Your delayed lines: furthest below what your role needs. The black mark is the target.">
          {o.lagging.length ? <ul className="mt-5 flex flex-col gap-4">{o.lagging.map((s) => <SkillTrack key={s.name} skill={s} color="#c2410c" />)}</ul> : <p className="mt-4 text-[13.5px] text-[var(--m-muted)]">No measured skill is below its target. Measure more skills to see what to improve.</p>}
          <Link href="/dashboard/skills?view=gaps" className="mt-auto inline-flex items-center gap-1 pt-4 text-[13px] font-bold text-[var(--m-ink)] hover:underline">Full gap analysis <ArrowRight size={14} aria-hidden /></Link>
        </Panel>
        {arena}
      </div>

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="At a glance">
        {[
          { value: `${o.proven}/${o.total}`, label: "Skills proven", note: "backed by a passed task", href: "/dashboard/passport" },
          { value: `${o.measured}/${o.total}`, label: "Skills measured", note: "have a score, proven or not", href: "/dashboard/skills" },
          { value: vaultCount, label: "Proof in your vault", note: "saved evidence of your work", href: "/dashboard/vault" },
        ].map((s) => (
          <li key={s.label}><Link href={s.href} className="flex items-center gap-4 rounded-2xl border border-[var(--m-rule)]! bg-white px-4 py-3 hover:border-[var(--m-ink)]!"><span className="font-lp-display text-[28px] font-bold text-[var(--m-ink)]">{s.value}</span><span className="text-[12px] text-[var(--m-muted)]"><strong className="block text-[13px] text-[var(--m-ink)]">{s.label}</strong>{s.note}</span></Link></li>
        ))}
      </ul>
    </div>
  );
}
