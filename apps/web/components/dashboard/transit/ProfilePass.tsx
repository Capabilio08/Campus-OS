import Link from "next/link";
import { GraduationCap, Layers, School } from "lucide-react";
import { AvatarUpload } from "@/components/profile/AvatarUpload";
import { initialsOf } from "@/lib/dashboard/viewer";
import type { DashboardData } from "@/lib/dashboard/data";
import type { Overview } from "@/lib/dashboard/overview";

const CHIP = "flex items-center gap-1.5 rounded-full border border-white/25! px-3 py-1 text-[12px] font-bold";

/** The student's travel pass: photo, who they are, where they are headed and their rating. */
export function ProfilePass({ data, avatarUrl, roleName, overview }: { data: DashboardData; avatarUrl: string | null; roleName: string | null; overview: Overview | null }) {
  const name = data.fullName ?? "Student";
  return (
    <header className="mb-4 overflow-hidden rounded-3xl bg-[var(--m-ink)] text-white">
      <div aria-hidden className="flex h-2"><span className="flex-[3] bg-[var(--m-accent)]" /><span className="flex-[2] bg-[#0d7a45]" /><span className="flex-1 bg-[#0b5cad]" /></div>
      <div className="flex flex-col gap-6 p-5 sm:p-7 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 flex-col gap-5 sm:flex-row sm:items-center">
          <div className="self-start sm:self-center"><AvatarUpload avatarUrl={avatarUrl} initials={initialsOf(data.fullName, data.email)} large /></div>
          <div className="min-w-0">
            <h1 className="break-words font-lp-display text-[30px] font-bold leading-[1.05] sm:text-[40px]">{name}</h1>
            <p className="mt-1.5 text-[14px] text-white/75">{roleName ? <>Travelling to <strong className="text-white">{roleName}</strong></> : "Destination not chosen yet"} · <Link href="/profile" className="font-bold text-white underline underline-offset-4">View profile</Link></p>
            <div className="mt-3 flex flex-wrap gap-2">
              {data.collegeName && <span className={CHIP}><School size={13} aria-hidden />{data.collegeName}</span>}
              {data.branch && <span className={CHIP}><Layers size={13} aria-hidden />{data.branch}</span>}
              {data.yearLabel && <span className={CHIP}><GraduationCap size={13} aria-hidden />{data.yearLabel}</span>}
            </div>
          </div>
        </div>
        {overview && (
          <div className="shrink-0 rounded-2xl bg-white p-4 text-[var(--m-ink)] lg:w-64">
            <p className="text-[12px] font-bold text-[var(--m-muted)]">Your rating (ELO)</p>
            <p className="flex items-baseline gap-2"><span className="font-lp-display text-[44px] font-bold leading-none">{overview.elo}</span><span className="text-[13px] font-bold">{overview.tier.label}</span></p>
            <div className="mt-2 h-2 rounded-full bg-[var(--m-rule)]" role="img" aria-label={`${overview.tierProgress} percent of the way to ${overview.nextTier ?? "the top tier"}`}><div className="h-full rounded-full bg-[var(--m-accent)]" style={{ width: `${overview.tierProgress}%` }} /></div>
            <p className="mt-2 text-[12px] leading-snug text-[var(--m-muted)]">Goes up when you pass Arena tasks.{overview.nextTier ? ` ${overview.tierProgress}% of the way to ${overview.nextTier}.` : ""}</p>
          </div>
        )}
      </div>
    </header>
  );
}
