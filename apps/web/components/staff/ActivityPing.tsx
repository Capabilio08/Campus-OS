"use client";

import { useEffect } from "react";
import { PING_SECONDS, countsNow } from "@/lib/staff/activity-shared";

/** Counts active learning time on a learning page: one ping a minute, only while the page is visible and being used. Renders nothing. */
export function ActivityPing() {
  useEffect(() => {
    let lastInput = Date.now();
    const touch = () => { lastInput = Date.now(); };
    const events = ["keydown", "pointermove", "pointerdown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const id = window.setInterval(() => {
      if (!countsNow(document.visibilityState === "visible", (Date.now() - lastInput) / 1000)) return;
      void fetch("/api/staff/activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
    }, PING_SECONDS * 1000);
    return () => {
      window.clearInterval(id);
      events.forEach((e) => window.removeEventListener(e, touch));
    };
  }, []);
  return null;
}
