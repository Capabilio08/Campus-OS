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

  const item = "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13.5px] font-semibold text-[#0c1020] transition-colors hover:bg-[#f4f2ec]";

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${institutionName}`} className="flex h-9 items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 hover:bg-[#f4f2ec]">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0c1020] text-[11px] font-extrabold text-[#fff]">{initials}</span>
        <ChevronDown size={15} aria-hidden className={`text-[#5b6075] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-11 z-40 w-64 rounded-2xl border border-[#e8e6df] bg-[#fff] p-1.5 shadow-[0_14px_34px_-14px_rgba(12,16,32,0.3)]">
          <div className="px-3 py-2.5">
            <p className="text-[13.5px] font-bold leading-snug text-[#0c1020]">{institutionName}</p>
            <p className="mt-0.5 text-[12.5px] text-[#5b6075]">{roleLabel}</p>
          </div>
          <div className="my-1 h-px bg-[#eceae2]" />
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
