"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const EVERY_MS = 60_000;

/** Re-reads the page's server data every minute while it is on screen, and says when it last did. */
export function LiveRefresh({ at }: { at: string }) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const tick = () => {
      setPaused(document.visibilityState !== "visible");
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(tick, EVERY_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router]);
  return (
    <p className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[#fff]/75">
      <span className={`h-2 w-2 rounded-full ${paused ? "bg-[#fff]/40" : "animate-pulse bg-[#6ee7a8] motion-reduce:animate-none"}`} aria-hidden />
      Updated {at}, refreshes every minute
    </p>
  );
}
