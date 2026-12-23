"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  Compass,
  Eye,
  LayoutGrid,
  PanelsTopLeft,
  Menu,
  Settings,
  Upload,
  X,
  type LucideIcon,
} from "lucide-react";
import clsx from "clsx";
import "@/components/campus/campus.css";
import "@/components/campus/glass.css";
import { campusFonts } from "@/components/campus/font";
import type { OrgNavGroup } from "@/lib/org/nav";
import { CAMPUS_NAV } from "@/lib/campus/modules";
import { OrgAccountMenu } from "@/components/org/OrgAccountMenu";
import { OrgHeaderSearch } from "@/components/org/OrgHeaderSearch";
import { NotificationBadge } from "@/components/notifications/NotificationBadge";
import { HostelComplaintPopup } from "@/components/campus/HostelComplaintPopup";

const CAMPUS_ICONS: Record<string, LucideIcon> = {
  ...Object.fromEntries(CAMPUS_NAV.map((i) => [i.href, i.icon])),
  "/org/campus": PanelsTopLeft,
  "/org/campus/import": Upload,
};

const SECTION_GROUPS: { label: string; hrefs: string[] }[] = [
  { label: "Workspace", hrefs: ["/org/campus", "/org/campus/import", "/org/campus/public"] },
  { label: "People", hrefs: ["/org/campus/admissions", "/org/campus/students", "/org/campus/people", "/org/campus/faculty", "/org/campus/alumni"] },
  { label: "Academics", hrefs: ["/org/campus/academics", "/org/campus/attendance", "/org/campus/results", "/org/campus/obe", "/org/campus/placements", "/org/campus/research"] },
  { label: "Operations", hrefs: ["/org/campus/finance", "/org/campus/inventory", "/org/campus/front-desk", "/org/campus/transport", "/org/campus/hostel", "/org/campus/library"] },
  { label: "Governance & life", hrefs: ["/org/campus/committees", "/org/campus/campus-life"] },
  { label: "Platform", hrefs: ["/org/campus/integrations"] },
];

const SHORT_LABEL: Record<string, string> = {
  Home: "Overview",
  "Faculty and staff": "Faculty & staff",
  "Training and placements": "Placements",
};

function isItemActive(pathname: string, href: string): boolean {
  if (href === "/org/campus") return pathname === "/org/campus";
  if (href === "/org/campus/academics") {
    return (
      pathname === href ||
      pathname.startsWith(`${href}/`) ||
      pathname.startsWith("/org/campus/curriculum") ||
      pathname.startsWith("/org/campus/calendar")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter((w) => /^[A-Za-z]/.test(w))
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "•"
  );
}

/** Shown inside a Link: while the next page is loading the button pulses, so a click is never silent. */
function LinkPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden data-pending={pending} className="pointer-events-none absolute inset-0" />;
}

function TopAction({
  href,
  label,
  external,
  badge,
  children,
}: {
  href: string;
  label: string;
  external?: boolean;
  badge?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const current = !external && (pathname === href || pathname.startsWith(`${href}/`));
  return (
    <Link
      href={href}
      data-tip={label}
      aria-label={label}
      aria-current={current ? "page" : undefined}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="cos-glass-btn"
    >
      {children}
      {!external && <LinkPending />}
      {badge}
    </Link>
  );
}

function BrandLockup({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href="/org/campus"
      onClick={onNavigate}
      aria-label="Campus OS, workspace home"
      className="flex shrink-0 items-center"
    >
      <Image
        src="/brand/campus-os-logo.png"
        alt="Campus OS"
        width={1130}
        height={234}
        priority
        className="h-[26px] w-auto sm:h-[30px]"
      />
    </Link>
  );
}

export function CampusShell({
  institutionName,
  roleLabel,
  groups,
  publicHref,
  approved,
  children,
}: {
  institutionName: string;
  roleLabel: string;
  groups: OrgNavGroup[];
  publicHref?: string;
  approved: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = drawer.current;
    if (!drawerOpen || !dialog) return;
    dialog.showModal();
    const desktop = window.matchMedia("(min-width: 1024px)");
    const close = () => setDrawerOpen(false);
    desktop.addEventListener("change", close);
    return () => {
      desktop.removeEventListener("change", close);
      dialog.close();
    };
  }, [drawerOpen]);

  const allowedMap = new Map<string, { label: string; href: string }>();
  for (const g of groups) {
    for (const item of g.items) {
      allowedMap.set(item.href, { label: item.label, href: item.href });
    }
  }
  allowedMap.set("/org/campus/import", { label: "Import data", href: "/org/campus/import" });

  const sidebarSections = SECTION_GROUPS.map((sec) => ({
    label: sec.label,
    items: sec.hrefs
      .map((href) => allowedMap.get(href))
      .filter((x): x is { label: string; href: string } => Boolean(x)),
  })).filter((sec) => sec.items.length > 0);

  const activeEntry = [...allowedMap.values()]
    .sort((a, b) => b.href.length - a.href.length)
    .find((item) => isItemActive(pathname, item.href));

  const currentLabel = activeEntry ? (SHORT_LABEL[activeEntry.label] ?? activeEntry.label) : "Workspace";

  const sidebarContent = (
    <div className="campus-rail flex h-full flex-col">
      <div className="flex h-[60px] shrink-0 items-center justify-between px-4">
        <BrandLockup onNavigate={() => setDrawerOpen(false)} />
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation menu"
          className="grid h-8 w-8 place-items-center rounded-lg text-[var(--m-muted)] hover:bg-[var(--m-ground)] hover:text-[var(--m-ink)] lg:hidden"
        >
          <X size={18} />
        </button>
      </div>

      <div className="px-3 pb-3">
        <div
          className="rail-college flex items-center gap-2.5 rounded-[12px] border border-[var(--m-rule)] bg-[#fff] p-2.5"
          title={institutionName}
        >
          <span
            className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[var(--m-accent-soft)] text-[11px] font-bold tracking-[-0.02em] text-[var(--m-accent-ink)]"
            aria-hidden="true"
          >
            {initialsOf(institutionName)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-semibold leading-tight text-[var(--m-ink)]">
              {institutionName}
            </p>
            <p className="truncate text-[11px] leading-tight text-[var(--m-muted)]">{roleLabel}</p>
          </div>
        </div>
      </div>

      <nav aria-label="Campus OS navigation" className="flex-1 overflow-y-auto px-3 pb-4">
        <div className="flex flex-col gap-4">
          {sidebarSections.map((sec) => (
            <div key={sec.label}>
              <p className="mb-1.5 px-2.5 text-[10.5px] uppercase font-bold tracking-[0.1em] text-[var(--m-muted)]">
                {sec.label}
              </p>
              <ul className="flex flex-col gap-0.5">
                {sec.items.map((item) => {
                  const active = isItemActive(pathname, item.href);
                  const Icon = CAMPUS_ICONS[item.href] ?? LayoutGrid;
                  const label = SHORT_LABEL[item.label] ?? item.label;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setDrawerOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={clsx(
                          "group relative flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13.5px] transition-colors duration-150",
                          active
                            ? "bg-[var(--m-accent-soft)] font-semibold text-[var(--m-accent-ink)]"
                            : "font-medium text-[var(--m-muted)] hover:bg-[var(--m-ground)] hover:text-[var(--m-ink)]"
                        )}
                      >
                        <Icon
                          size={16}
                          strokeWidth={active ? 2.15 : 1.85}
                          className={clsx(
                            "shrink-0 transition-colors",
                            active ? "text-[var(--m-accent)]" : "text-[var(--m-off)] group-hover:text-[var(--m-ink)]"
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate">{label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

    </div>
  );

  return (
    <div className={`cos-shell org-theme org-ws min-h-[100dvh] ${campusFonts}`}>
      <a
        href="#campus-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--m-ink)] focus:px-4 focus:py-2 focus:text-[13px] focus:font-semibold focus:text-[#fff]"
      >
        Skip to main content
      </a>

      {/* Desktop left architectural rail */}
      <aside className="cos-sidebar fixed inset-y-0 left-0 z-30 hidden w-[238px] lg:flex lg:flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile navigation drawer */}
      <dialog
        ref={drawer}
        className="campus-drawer"
        aria-label="Campus OS navigation"
        onCancel={() => setDrawerOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setDrawerOpen(false);
        }}
      >
        {drawerOpen && sidebarContent}
      </dialog>

      {/* Main content area */}
      <div className="flex min-h-[100dvh] flex-col lg:pl-[238px]">
        <header className="cos-topbar sticky top-0 z-20 flex h-[60px] shrink-0 items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-[var(--m-rule)] bg-[#fff] text-[var(--m-ink)] lg:hidden"
          >
            <Menu size={18} />
          </button>

          <div className="hidden min-w-0 items-center gap-2 text-[13px] sm:flex">
            <Link
              href="/org/campus"
              className="hidden font-medium text-[var(--m-muted)] transition-colors hover:text-[var(--m-ink)] sm:inline"
            >
              Campus OS
            </Link>
            <span className="cos-mono hidden text-[var(--m-off)] sm:inline" aria-hidden="true">
              /
            </span>
            <span className="truncate font-semibold text-[var(--m-ink)]">{currentLabel}</span>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
            <OrgHeaderSearch />

            <div className="cos-glass">
              {publicHref && (
                <TopAction href="/org/campus/public" label="Public page">
                  <Eye size={17} strokeWidth={1.9} />
                </TopAction>
              )}
              <TopAction
                href="/org/notifications"
                label="Notifications"
                badge={<NotificationBadge className="absolute -right-0.5 -top-0.5 h-[16px] min-w-[16px] text-[10px]" />}
              >
                <Bell size={17} strokeWidth={1.9} />
              </TopAction>
              <TopAction href="/org/settings" label="Settings">
                <Settings size={17} strokeWidth={1.9} />
              </TopAction>
              <span aria-hidden className="cos-glass-sep" />
              <OrgAccountMenu
                approved={approved}
                institutionName={institutionName}
                roleLabel={roleLabel}
                publicHref={publicHref}
                initials={initialsOf(institutionName)}
              />
            </div>
          </div>
        </header>

        <main id="campus-main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
          {children}
        </main>
        <HostelComplaintPopup />
      </div>
    </div>
  );
}
