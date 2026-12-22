import Link from "next/link";
import type { ReactNode } from "react";
import { currentPerson } from "@/lib/campus/person";
import { MENU, ProfileCard, SideRail } from "@/components/campus/social/PulseRail";
import { Notifications } from "@/components/campus/social/Notifications";
import { SignOutButton } from "@/components/settings/SignOutButton";
import { campusFonts } from "@/components/campus/font";
import "@/components/campus/campus.css";

export const metadata = { title: "Campus — Campus OS" };

/** Laid out like Capabilio Pulse: a 240px left column, a flexible centre and a 320px right column, 24px apart. */
export default async function MeLayout({ children }: { children: ReactNode }) {
  const me = await currentPerson();
  return (
    <div className={`cos-shell org-theme org-ws min-h-[100dvh] ${campusFonts}`}>
      <header className="me-bar">
        <Link href="/me" aria-label="Campus OS home">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/campus-os-logo.png" alt="Campus OS" height={34} style={{ height: 34, width: "auto" }} /></Link>
        <form action="/me/search" role="search" className="me-search"><input type="search" name="q" aria-label="Search people and communities" placeholder="Search people and communities" /></form>
        <Notifications />
        <span className="me-who"><b>{me.name}</b><small>{me.sub}</small></span>
        <SignOutButton />
      </header>
      <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_320px]">
          <div className="hidden lg:block"><div className="sticky top-24 flex flex-col gap-4"><ProfileCard me={me} /></div></div>
          <main className="min-w-0">
            <nav aria-label="Community sections" className="mb-4 flex gap-2 overflow-x-auto lg:hidden">{MENU.map((m) => <Link key={m.href} href={m.href} className="sd-chip whitespace-nowrap">{m.label}</Link>)}</nav>
            {children}
          </main>
          <div className="hidden xl:block"><div className="sticky top-24"><SideRail me={me} /></div></div>
        </div>
      </div>
    </div>
  );
}
