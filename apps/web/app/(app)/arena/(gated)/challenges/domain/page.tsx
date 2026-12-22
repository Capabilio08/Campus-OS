import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { getStageState } from "@/lib/stage/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getStudentDirection } from "@/lib/career/direction";
import { loadDomainSet } from "@/lib/arena-challenges/domain-set";
import { getEngagedRoleKey, listEnabledRoles } from "@/lib/arena-workstations/taxonomy";
import { resolveDomainRole } from "@/lib/arena-workstations/role-resolution";
import { chooseDomainSource } from "@/lib/arena-challenges/domain-source";
import { TrackChallengesBoard } from "@/components/arena/TrackChallengesBoard";
import { DomainSetList } from "@/components/arena/domain/DomainSetList";
import { DomainCountdown } from "@/components/arena/domain/DomainCountdown";
import { SessionPanel } from "@/components/arena/session/SessionBoundary";
import { RoleToolkitPanel } from "@/components/arena/RoleToolkitPanel";
import { toolkitFor } from "@/lib/arena-roles/toolkit";

export const metadata: Metadata = {
  title: "Domain Challenges — Arena — Capabilio AI",
  description: "Work tickets for your target career — own leaderboard, streak, and history.",
};

const SET_CAREER_HREF = "/dashboard/roadmap";

function Notice({ title, body, cta }: { title: string; body: string; cta?: { href: string; label: string }[] }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--m-rule)] bg-white px-6 py-12 text-center">
      <p className="font-lp-body text-[14px] font-semibold text-[var(--m-ink)]">{title}</p>
      <p className="mx-auto mt-1 max-w-md font-lp-body text-[13px] text-app-muted">{body}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-4">
        {(cta ?? []).map((c) => (
          <Link key={c.href} href={c.href} className="font-lp-body text-[13px] font-semibold text-app-orange hover:underline">
            {c.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

export default async function DomainChallengesPage() {
  const { user } = await requireAuthedUser();
  const which = "primary"; // Domain tickets follow the main career; a Plan B must be set to unlock them
  const service = createServiceClient();
  const { stage } = await getStageState(user.id);
  const isStudent = stage === "student";
  // role resolution inputs are independent of the set, so they run alongside it (the same resolution the workstation API uses)
  const [view, roles, direction, engagedRoleKey] = await Promise.all([
    loadDomainSet(service, user.id, which, new Date(), { skipPlanB: !isStudent }),
    listEnabledRoles(service),
    getStudentDirection(service, user.id),
    getEngagedRoleKey(service, user.id),
  ]);
  const setCareerHref = isStudent ? SET_CAREER_HREF : "/assessment";

  let body: React.ReactNode;
  if (view.state === "unset" || view.state === "exploring") {
    body = (
      <Notice
        title={view.state === "exploring" ? "You are still exploring" : "Set your target career"}
        body="Domain challenges are real work tickets for the role you want. Pick a career and they appear here — we don't guess one for you."
        cta={[{ href: setCareerHref, label: isStudent ? "Choose a career in Career Path" : "Choose your target role" }] }
      />
    );
  } else if (view.state === "no_plan_b") {
    const planBOpen = Boolean(direction?.planBOpen);
    body = (
      <Notice
        title="Domain challenges start with your Plan B"
        body={`Until then your roadmap, SkillStudio and Stream challenges help you learn about ${view.primary} and build your base. Domain tickets begin once you choose to continue in your role or move to another in 3rd year.`}
        cta={[...(planBOpen ? [{ href: "/dashboard/roadmap", label: "Answer Plan B" }] : []), ...(isStudent ? [{ href: "/arena/challenges/stream", label: "Go to Stream challenges" }] : [])]}
      />
    );
  } else {
    // the same role resolution the workstation API uses, so the page and the API cannot disagree
    const resolvedRole = resolveDomainRole(roles, { activeRoleKey: direction?.activeRoleKey ?? null, engagedRoleKey, statedRole: view.career.name }).role;
    const hasWorkstation = resolvedRole !== null;
    const toolkit = resolvedRole ? toolkitFor(resolvedRole.role_key) : null;
    const source = chooseDomainSource({ hasWorkstation, catalogItems: view.items.length, catalogCountdown: Boolean(view.unlockAt) });
    body = (
      <>
        <div className="mb-5 flex flex-wrap items-center gap-2 font-lp-body text-[13px]">
          <span className="text-app-muted">Your role:</span>
          <span className="rounded-full bg-app-blue-container px-3 py-1 font-semibold text-app-blue">{view.career.name}</span>
        </div>
        {source === "workstation" ? (
          <>
            {/* one thing first: today's ticket. The long assessment and the tool list are there for whoever wants them */}
            <TrackChallengesBoard track="domain" />
            <section aria-labelledby="later" className="mt-10 border-t border-[var(--m-rule)] pt-6">
              <h2 id="later" className="font-lp-display text-[20px] font-bold text-[var(--m-ink)]">Later, if you want more</h2>
              <p className="mb-4 mt-1 max-w-[62ch] font-lp-body text-[13.5px] text-app-muted">A Proof Session is a longer, multi-step assessment. It is optional, and it can start only when you have no daily ticket open.</p>
              <SessionPanel />
              {toolkit && <RoleToolkitPanel toolkit={toolkit} />}
            </section>
          </>
        ) : source === "catalog" ? (
          <TrackChallengesBoard
            track="domain"
            workspace={view.unlockAt ? <DomainCountdown unlockAt={view.unlockAt} /> : <DomainSetList items={view.items} />}
          />
        ) : (
          <Notice
            title={`No challenges configured yet for ${view.career.name}`}
            body="We only show real, reviewed challenges. You can try another track while this one is being built."
            cta={[...(isStudent ? [{ href: "/arena/challenges/stream", label: "Go to Stream challenges" }] : [])]}
          />
        )}
      </>
    );
  }

  return (
    <div>
      <Link href="/arena/challenges" className="inline-flex items-center gap-1.5 font-lp-body text-[13px] text-app-muted hover:text-[var(--m-ink)]">
        <ArrowLeft size={14} />
        Challenges
      </Link>
      <h1 className="mt-2 font-lp-display text-[26px] font-bold text-[var(--m-ink)]">Domain Challenges</h1>
      <p className="mt-1 font-lp-body text-[13px] text-app-muted">Work tickets for your target career role.</p>
      <div className="pt-6">{body}</div>
    </div>
  );
}
