import type { Metadata } from "next";
import Link from "next/link";
import { requireAuthedUser } from "@/lib/supabase/auth";
import { campusQueryParams } from "@/lib/campus/db";
import { SignOutButton } from "@/components/settings/SignOutButton";
import { campusFonts } from "@/components/campus/font";
import "@/components/campus/campus.css";

export const metadata: Metadata = { title: "Campus access — Campus OS" };

const WORDS: Record<string, { title: string; body: string }> = {
  graduated: { title: "Congratulations, you have graduated", body: "Campus OS is for your time at college, so your campus access has closed. The college keeps your campus record. Your Capabilio Career OS account carries on with you: your profile, posts, ELO and projects stay yours." },
  withdrawn: { title: "Your campus access has closed", body: "Campus OS is for current students, so you can no longer sign in here. The college keeps your campus record. Your Capabilio Career OS account carries on separately." },
  suspended: { title: "Your campus access is paused", body: "The college office has paused your access to the campus community. Please contact the office. Nothing has been deleted." },
};

export default async function CampusClosed() {
  const { user } = await requireAuthedUser();
  const [s] = await campusQueryParams<{ status: string; college: string }>(
    "select s.status, coalesce(i.name, 'your college') college from sis.students s join platform.colleges c on c.id=s.college_id left join institutions i on i.id=c.institution_id where lower(s.email)=lower($1) order by (s.status='active') desc limit 1", [user.email ?? ""]);
  const w = WORDS[s?.status ?? "withdrawn"] ?? WORDS.withdrawn;
  return (
    <div className={`cos-shell org-theme org-ws grid min-h-[100dvh] place-items-center p-6 ${campusFonts}`}>
      <div className="o-card flex max-w-[520px] flex-col gap-4 p-8 text-center">
        <h1 className="me-h">{w.title}</h1>
        <p className="text-[14.5px]">{w.body}</p>
        {s?.status !== "suspended" && <a href="https://capabilio.online" className="o-btn self-center">Continue on Capabilio Career OS</a>}
        <p className="text-[12.5px] text-[var(--m-muted)]">Signed in as {user.email} · {s?.college}</p>
        <div className="self-center"><SignOutButton /></div>
        <Link href="/" className="sr-only">Home</Link>
      </div>
    </div>
  );
}
