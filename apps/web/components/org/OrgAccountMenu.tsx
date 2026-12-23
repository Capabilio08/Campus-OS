"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ExternalLink, LogOut } from "lucide-react";
import { signOut } from "@/components/login/auth";

/** The account menu: the college and your role, a link to the public page, and sign out. Kept plain on purpose. */
export function OrgAccountMenu({ institutionName, roleLabel, publicHref, initials }: { approved?: boolean; institutionName: string; roleLabel: string; publicHref?: string; initials: string }) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
    router.refresh();
    router.push("/login?path=organisation");
  }

  const item = "cos-glass-item";

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${institutionName}`} data-tip="Account" className="cos-glass-btn !flex !w-auto items-center gap-1 pl-1 pr-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0c1020] text-[11px] font-extrabold text-[#fff] ring-2 ring-white/80">{initials}</span>
        <ChevronDown size={15} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div role="menu" className="cos-glass-menu absolute right-0 top-[3.1rem] z-40 w-64 rounded-[22px] p-1.5">
          <div className="px-3 py-2.5">
            <p className="text-[13.5px] font-bold leading-snug text-[#0c1020]">{institutionName}</p>
            <p className="mt-0.5 text-[12.5px] text-[#5b6075]">{roleLabel}</p>
          </div>
          <div className="mx-2 my-1 h-px bg-[#0c1020]/10" />
          {publicHref && (
            <Link href={publicHref} target="_blank" rel="noopener noreferrer" role="menuitem" onClick={() => setOpen(false)} className={item}>
              <ExternalLink size={16} aria-hidden className="text-[#5b6075]" /> Public page
            </Link>
          )}
          <button type="button" role="menuitem" onClick={handleSignOut} disabled={signingOut} className={`${item} disabled:opacity-60`}>
            <LogOut size={16} aria-hidden className="text-[#5b6075]" /> {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}
