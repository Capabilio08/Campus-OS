import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BarChart3, Clock, Database, FileText, GraduationCap, type LucideIcon } from "lucide-react";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getStageState } from "@/lib/stage/server";
import { resolveStreamScope } from "@/lib/arena-challenges/resolve-scope";
import { createServiceClient } from "@/lib/supabase/service";
import { getCareerIntent } from "@/lib/careers/intent";
import { loadStreamGate } from "@/lib/arena-challenges/stream-gate";
import { STREAM_FIRST_YEAR } from "@/lib/career/term";
import { ProfileRuleNote } from "@/components/skillstudio/ProfileRuleNote";
import { ArenaSubNav } from "@/components/arena/ArenaSubNav";
import { AreaHero } from "@/components/metro/AreaHero";

export const metadata: Metadata = {
  title: "Challenges — Arena — Capabilio AI",
  description: "Stream challenges from your branch, and Domain work tickets for your chosen career — two separate tracks.",
};

const ACCENT = {
  orange: { chip: "bg-app-orange-container text-app-orange", badge: "bg-app-orange-container text-app-orange", cta: "bg-app-orange-container text-app-orange group-hover:bg-app-orange group-hover:text-white", ring: "hover:border-app-orange/40" },
  blue: { chip: "bg-app-blue-container text-app-blue", badge: "bg-app-blue-container text-app-blue", cta: "bg-app-blue-container text-app-blue group-hover:bg-app-blue group-hover:text-white", ring: "hover:border-app-blue/40" },
} as const;

export default async function ArenaChallengesPage() {
  const { supabase, user } = await requireAuthedUser();
  const [scope, { intent }, { stage }] = await Promise.all([resolveStreamScope(supabase, user.id), getCareerIntent(createServiceClient(), user.id), getStageState(user.id)]);
  const isStudent = stage === "student";
  const streamOpen = !isStudent || (await loadStreamGate(createServiceClient(), user.id)).open;
  // Domain follows the Plan B answer: same role keeps the onboarding role, change role makes the new one the main role, anything else has no Domain yet.
  // A graduate has no Plan B: their target role from the assessment drives Domain straight away.
  const target = !isStudent ? intent.primary?.name ?? null : intent.planBKind === "same_role" || intent.planBKind === "change_role" ? intent.primary?.name ?? null : null;

  return (
    <div>
      <AreaHero tone="dark" title="Arena" intro={isStudent ? "Two separate tracks — pick one. Each has its own leaderboard, streak, and history." : "Real work tickets for your target role. Finish one to earn ELO and add proof to your portfolio."} nav={<ArenaSubNav />} />

      <div className="pt-5"><ProfileRuleNote where="arena" /></div>

      <div className={`grid grid-cols-1 gap-6 pt-5 ${isStudent ? "lg:grid-cols-2" : "mx-auto max-w-2xl"}`}>
        {isStudent && <TrackCard
          href="/arena/challenges/stream"
          icon={GraduationCap}
          accent="orange"
          badge="Stream"
          title="Stream Challenges"
          description={
            !streamOpen
              ? `Weekly challenges from your own branch subjects open in year ${STREAM_FIRST_YEAR}. Until then, follow your roadmap, learn in SkillStudio and build projects.`
              : scope
              ? "Spin the wheel every Sunday to get 4 to 9 fresh challenges, drawn straight from your own branch and subjects. Practice regularly, build subject skills, and get better every week."
              : "Add your branch in Education to unlock a weekly wheel spin and 4 to 9 challenges from your own curriculum."
          }
          count="4–9 challenges"
          timing="8–15 min each"
          reward="Earn points"
          context={!streamOpen ? { text: `Opens in year ${STREAM_FIRST_YEAR}`, href: "/dashboard/roadmap", label: "Open your roadmap" } : scope ? { text: `Your stream: ${scope.branch}` } : { text: "No branch on your profile yet", href: "/profile", label: "Add your branch" }}
        />}
        <TrackCard
          href="/arena/challenges/domain"
          icon={Database}
          accent="blue"
          badge="Domain"
          title="Domain Challenges"
          description={target ? "Work on a real-world ticket for your career role. Finish it, and the next one unlocks a day later." : isStudent ? "Real-world tickets for your career role. They begin once you answer Plan B in 3rd year; until then, your roadmap, SkillStudio and Stream challenges build your base." : "Real-world tickets for your target role. Set your target role in the assessment and they begin."}
          count="One ticket at a time"
          timing="8–15 min each"
          reward="Earn ELO"
          context={{ text: target ? `Your role: ${target}` : isStudent ? "Starts after Plan B in 3rd year" : "Choose your target role in the assessment" }}
        />
      </div>
    </div>
  );
}

function TrackCard({
  href,
  icon: Icon,
  accent,
  badge,
  title,
  description,
  count,
  timing,
  reward,
  context,
}: {
  href: string;
  icon: LucideIcon;
  accent: keyof typeof ACCENT;
  badge: string;
  title: string;
  description: string;
  count: string;
  timing: string;
  reward: string;
  context: { text: string; href?: string; label?: string };
}) {
  const a = ACCENT[accent];
  return (
    <div className="flex flex-col gap-2.5">
    <Link
      href={href}
      className={`group flex flex-col gap-6 rounded-[28px] border border-[var(--m-rule)] bg-white p-8 transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_20px_48px_-24px_rgba(0,0,0,0.25)] ${a.ring}`}
    >
      <div className="flex items-start justify-between">
        <span className={`flex h-14 w-14 items-center justify-center rounded-2xl ${a.chip}`}>
          <Icon size={26} strokeWidth={1.75} />
        </span>
        <span className={`rounded-full px-3.5 py-1.5 font-lp-mono text-[11px] font-bold uppercase tracking-wider ${a.badge}`}>{badge}</span>
      </div>

      <div>
        <h2 className="font-serif text-[26px] font-bold leading-tight text-[var(--m-ink)]">{title}</h2>
        <p className="mt-2.5 font-lp-body text-[14.5px] leading-relaxed text-app-muted">{description}</p>
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-[var(--m-rule)] pt-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-lp-body text-[13px] text-app-muted">
          <span className="flex items-center gap-1.5">
            <FileText size={15} strokeWidth={1.75} />
            {count}
          </span>
          <span className="flex items-center gap-1.5">
            <Clock size={15} strokeWidth={1.75} />
            {timing}
          </span>
          <span className="flex items-center gap-1.5">
            <BarChart3 size={15} strokeWidth={1.75} />
            {reward}
          </span>
        </div>
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${a.cta}`}>
          <ArrowRight size={18} className="transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
    <p className="px-2 font-lp-body text-[12.5px] text-app-muted">
      {context.text}
      {context.href && context.label && (
        <>
          {" "}·{" "}
          <Link href={context.href} className="font-semibold text-[var(--m-ink)] hover:underline">
            {context.label}
          </Link>
        </>
      )}
    </p>
    </div>
  );
}
