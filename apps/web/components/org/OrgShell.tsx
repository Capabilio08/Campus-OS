"use client";

import { Fragment, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Building2, BarChart3, CalendarDays, BookOpen, Briefcase, Eye, FolderKanban, GraduationCap, LayoutDashboard, Megaphone, MessagesSquare, School, Settings, Target, Trophy, UserCheck, Users, type LucideIcon } from "lucide-react";
import clsx from "clsx";
import "@/components/metro/metro.css";
import "@/components/campus/campus.css";
import { campusFonts } from "@/components/campus/font";
import type { OrgNavGroup } from "@/lib/org/nav";
import { CAMPUS_NAV } from "@/lib/campus/modules";
import { OrgAccountMenu } from "./OrgAccountMenu";
import { OrgHeaderSearch } from "./OrgHeaderSearch";
import { CampusShell } from "@/components/campus/CampusShell";
import { NotificationBadge } from "@/components/notifications/NotificationBadge";

const ICONS: Record<string, LucideIcon> = {
  "/org": LayoutDashboard,
  "/company": LayoutDashboard,
  "/company/roles": Briefcase,
  "/company/requests": UserCheck,
  "/company/messages": MessagesSquare,
  "/company/profile": School,
  "/company/posts": Megaphone,
  "/company/followers": Users,
  "/company/team": UserCheck,
  "/staff": GraduationCap,
  "/org/profile": UserCheck,
  "/org/pulse": Megaphone,
  "/org/college": School,
  "/org/posts": Megaphone,
  "/org/students": Users,
  "/org/materials": BookOpen,
  "/org/projects": FolderKanban,
  "/org/placements": Briefcase,
  "/org/companies": Building2,
  "/org/members": UserCheck,
  "/org/team": UserCheck,
  "/org/curriculum": GraduationCap,
  "/org/career": Target,
  "/org/insights": BarChart3,
  "/org/outcomes": Trophy,
  "/org/chat": MessagesSquare,
  "/org/calendar": CalendarDays,
};

const CAMPUS_ICONS: Record<string, LucideIcon> = Object.fromEntries(CAMPUS_NAV.map((i) => [i.href, i.icon]));

function isActive(pathname: string, href: string): boolean {
  return href === "/org" || href === "/company" || href === "/org/campus" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "•";

/** Round glass button that slides its label out on hover or focus (the student app's settings-button style). */
function Dock({ href, label, external, badge, children }: { href: string; label: string; external?: boolean; badge?: ReactNode; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-label={label}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="group relative flex h-9 shrink-0 items-center rounded-full px-[9px] text-[var(--m-ink)] transition-[background-color,box-shadow,padding] duration-300 ease-out hover:bg-[#fff] hover:pr-4 hover:shadow-[0_4px_14px_-6px_rgba(60,40,0,0.4)] focus-visible:bg-[#fff] focus-visible:pr-4 motion-reduce:transition-none"
    >
      <span className="relative flex h-[20px] w-[20px] items-center justify-center">{children}{badge}</span>
      <span aria-hidden className="max-w-0 overflow-hidden whitespace-nowrap text-[13px] font-bold opacity-0 transition-[max-width,opacity,margin] duration-300 ease-out group-hover:ml-2 group-hover:max-w-[8rem] group-hover:opacity-100 group-focus-visible:ml-2 group-focus-visible:max-w-[8rem] group-focus-visible:opacity-100 motion-reduce:transition-none">
        {label}
      </span>
    </Link>
  );
}

export function OrgShell({
  institutionName,
  roleLabel,
  groups,
  publicHref,
  approved,
  variant = "org",
  children,
}: {
  institutionName: string;
  roleLabel: string;
  groups: OrgNavGroup[];
  /** the public page to preview; a company has none yet */
  publicHref?: string;
  approved: boolean;
  /** "company" is the employer workspace: its own home, and no college-only shortcuts */
  variant?: "org" | "company";
  children: ReactNode;
}) {
  const pathname = usePathname();
  const base = variant === "company" ? "/company" : "/org";
  const hasCollege = groups.some((g) => g.items.some((i) => i.href === "/org/college" || i.href === "/org/campus"));

  if (
    variant === "org" &&
    (pathname.startsWith("/org/campus") ||
      (hasCollege &&
        (pathname.startsWith("/org/college") ||
          pathname.startsWith("/org/notifications") ||
          pathname.startsWith("/org/settings"))))
  ) {
    return (
      <CampusShell
        institutionName={institutionName}
        roleLabel={roleLabel}
        groups={groups}
        publicHref={publicHref}
        approved={approved}
      >
        {children}
      </CampusShell>
    );
  }

  return (
    <div className={clsx("min-h-screen", variant === "org" && `org-theme org-ws cos-shell org-sections ${campusFonts}`)}>
      <header className="ws-topbar sticky top-0 z-30">
        <div className="mx-auto flex h-[64px] max-w-[1400px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Link href={variant === "company" ? "/company" : groups.some((g) => g.items.some((i) => i.href === "/org/campus")) ? "/org/campus" : "/org"} aria-label={variant === "company" ? "Capabilio AI, workspace home" : "Campus OS, workspace home"} className="flex shrink-0 items-center">
            {variant === "company" ? (
              <Image src="/brand/capabilio-logo.png" alt="Capabilio AI" width={1130} height={234} priority className="h-[26px] w-auto sm:h-[30px]" />
            ) : (
              <Image src="/brand/campus-os-logo.png" alt="Campus OS" width={1130} height={234} priority className="h-[26px] w-auto sm:h-[30px]" />
            )}
          </Link>

          <div className="ws-pill hidden min-w-0 items-center gap-2.5 rounded-full py-1 pl-1 pr-4 md:flex" title={institutionName}>
            <span className="o-logo-tile h-8 w-8 shrink-0 rounded-full text-[12px]" aria-hidden="true">
              {initialsOf(institutionName)}
            </span>
            <span className="min-w-0">
              <span className="block max-w-[26rem] truncate text-[13.5px] font-extrabold leading-tight text-[var(--m-ink)]">{institutionName}</span>
              <span className="block truncate text-[11.5px] leading-tight text-[var(--m-muted)]">{roleLabel}</span>
            </span>
          </div>

          {variant === "org" && <OrgHeaderSearch />}

          <div className="min-w-0 flex-1" />

          <div className="ws-pill flex shrink-0 items-center gap-0.5 rounded-full p-1">
            {publicHref && (
              <Dock href={publicHref} label="Public page" external>
                <Eye size={18} strokeWidth={2.2} />
              </Dock>
            )}
            {hasCollege && (
              <Dock href="/org/college" label="College page">
                <School size={18} strokeWidth={2.2} />
              </Dock>
            )}
            <Dock href={`${base}/notifications`} label="Notifications" badge={<NotificationBadge className="absolute -right-2.5 -top-2 h-[18px]" />}>
              <Bell size={18} strokeWidth={2.2} />
            </Dock>
            <Dock href={`${base}/settings`} label="Settings">
              <Settings size={18} strokeWidth={2.2} />
            </Dock>
            <span aria-hidden className="mx-1 h-6 w-px bg-[var(--m-rule)]" />
            <OrgAccountMenu approved={approved} institutionName={institutionName} roleLabel={roleLabel} publicHref={publicHref} initials={initialsOf(institutionName)} />
          </div>
        </div>
      </header>

      <nav aria-label="Organisation" className="sticky top-[64px] z-20 bg-[var(--m-ground)] px-4 pb-2">
        <div className="mx-auto flex max-w-full overflow-x-auto py-0.5">
          <div className="ws-pill m-auto inline-flex min-w-max items-center gap-0.5 rounded-full p-1">
            {groups.map((group, gi) => (
              <Fragment key={group.label}>
                {gi > 0 && <span aria-hidden className="mx-1 h-5 w-px bg-[var(--m-soft)]" />}
                {group.items.map((item) => {
                  const active = isActive(pathname, item.href) || (item.alsoActiveFor ?? []).some((h) => isActive(pathname, h)) || (item.href === "/org/campus/academics" && (pathname.startsWith("/org/campus/curriculum") || pathname.startsWith("/org/campus/calendar") || pathname.startsWith("/org/curriculum") || pathname.startsWith("/org/calendar")));
                  const Icon = ICONS[item.href] ?? CAMPUS_ICONS[item.href] ?? LayoutDashboard;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={clsx(
                        "flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[14px] font-bold transition-[background-color,color,box-shadow,transform] duration-200 ease-out active:scale-[0.97] motion-reduce:transition-none",
                        active ? "ws-thumb text-[var(--m-ink)]" : "text-[var(--m-muted)] hover:bg-[#fff]/60 hover:text-[var(--m-ink)]"
                      )}
                    >
                      <Icon size={16} strokeWidth={2.2} className={active ? "text-[var(--m-accent)]" : ""} aria-hidden="true" />
                      {item.label}
                    </Link>
                  );
                })}
              </Fragment>
            ))}
          </div>
        </div>
      </nav>

      {pathname.startsWith("/org/campus") ? (
        <main className="mx-auto max-w-[1760px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      ) : (
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1120px]">{children}</div>
        </main>
      )}
    </div>
  );
}
