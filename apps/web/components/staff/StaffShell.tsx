"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import { ArrowLeft } from "lucide-react";
import "./staff.css";

interface NavLink { href: string; label: string }

const FONT = "https://fonts.googleapis.com/css2?family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;0,7..72,700;1,7..72,400&display=swap";

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "•";

/**
 * Staff top bar: the college and role on the left, the sections as a glass pill, the person on the right.
 * Colours come from the workspace tokens (see staff.css); never bg-white / text-white here, they render as ink.
 */
export function StaffShell({ institution, role, personName, links, children }: { institution: string; role: string; personName?: string; links: NavLink[]; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isActive = (href: string) => (href === "/staff" ? pathname === "/staff" || pathname.startsWith("/staff/subjects") || pathname.startsWith("/staff/check") || pathname.startsWith("/staff/units") || pathname.startsWith("/staff/kit") || pathname.startsWith("/staff/lab") : pathname === href || pathname.startsWith(`${href}/`));
  return (
    <div className="staff-ui">
      <link rel="stylesheet" href={FONT} precedence="default" />
      <header className="ws-topbar sticky top-0 z-30">
        <div className="mx-auto flex h-[64px] max-w-[1200px] items-center gap-4 px-4 sm:px-6">
          <Link href="/staff" aria-label="Capabilio Staff, home" className="flex shrink-0 items-center gap-2.5">
            <Image src="/brand/capabilio-logo.png" alt="Capabilio AI" width={1130} height={234} priority className="h-[26px] w-auto" />
            <span className="st-serif hidden rounded-md bg-[var(--m-accent-soft)] px-2 py-0.5 text-[13px] font-bold text-[var(--m-accent-ink)] sm:inline">Staff</span>
          </Link>

          <nav aria-label="Staff" className="min-w-0 flex-1 overflow-x-auto">
            <div className="ws-pill mx-auto inline-flex min-w-max items-center gap-0.5 rounded-full p-1">
              {links.map((l) => {
                const active = isActive(l.href);
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    aria-current={active ? "page" : undefined}
                    className={clsx(
                      "whitespace-nowrap rounded-full px-3.5 py-1.5 text-[14px] font-bold transition-[background-color,color] duration-200 motion-reduce:transition-none",
                      active ? "ws-thumb text-[var(--m-ink)]" : "text-[var(--m-muted)] hover:text-[var(--m-ink)]"
                    )}
                  >
                    {l.label}
                  </Link>
                );
              })}
            </div>
          </nav>

          <div className="ws-pill flex shrink-0 items-center gap-2.5 rounded-full py-1 pl-1 pr-4" title={institution}>
            <span className="o-logo-tile flex h-8 w-8 items-center justify-center rounded-full text-[12px] font-extrabold" aria-hidden="true">
              {initialsOf(personName ?? institution)}
            </span>
            <span className="hidden min-w-0 md:block">
              <span className="block max-w-[16rem] truncate text-[13px] font-extrabold leading-tight text-[var(--m-ink)]">{personName ?? institution}</span>
              <span className="block max-w-[16rem] truncate text-[11.5px] leading-tight text-[var(--m-muted)]">
                {role}, {institution}
              </span>
            </span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
        {/* the kit, lab and check pages are reached from a subject and had no way back; unit and subject pages carry their own */}
        {/^\/staff\/(kit|lab|check)\/[^/]+$/.test(pathname) && (
          <button type="button" onClick={() => (window.history.length > 1 ? window.history.back() : router.push("/staff"))} className="o-btn-ghost mb-4 inline-flex items-center gap-1.5">
            <ArrowLeft size={15} aria-hidden /> Back
          </button>
        )}
        {children}
      </main>
    </div>
  );
}
