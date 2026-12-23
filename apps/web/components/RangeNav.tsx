'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

/** Time-range pills that respond on the click: the chosen pill lights up at once and the panels dim until the new numbers arrive. */
export function RangeNav({ ranges, current, base }: { ranges: number[]; current: number; base: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState(current);
  useEffect(() => setPicked(current), [current]);
  return (
      <nav className="gf-range" aria-label="Time range" aria-busy={pending}>
        {ranges.map((n) => (
          <a key={n} href={`${base}?days=${n}`} className={n === picked ? 'on' : undefined}
            onClick={(e) => { e.preventDefault(); if (n === picked) return; setPicked(n); start(() => router.push(`${base}?days=${n}`)); }}>Last {n} days</a>
        ))}
      </nav>
  );
}
