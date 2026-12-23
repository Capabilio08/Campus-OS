'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

/** Re-reads the page from the server every few seconds while it is visible, so what the teachers do shows up without a reload. */
export function LiveRefresh({ seconds = 5, enabled = true }: { seconds?: number; enabled?: boolean }) {
  const router = useRouter();
  const [ago, setAgo] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    const tick = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setAgo(Math.round((Date.now() - last) / 1000));
      if (Date.now() - last >= seconds * 1000) { router.refresh(); last = Date.now(); }
    }, 1000);
    return () => clearInterval(tick);
  }, [router, seconds, enabled]);
  if (!enabled) return <span className="live live-off">Not today, so it is not live</span>;
  return <span className="live" role="status"><i aria-hidden="true" />Live · updated {ago}s ago</span>;
}
