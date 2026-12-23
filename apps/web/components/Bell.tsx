'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Bell as BellIcon, CheckCheck } from 'lucide-react';

export interface Notice { key: string; tone: 'warn' | 'info'; title: string; detail: string; href: string }
const POLL_MS = 20_000;

/** The notification bell. It re-checks every 20 seconds, and the list clears itself when the work is done. */
export function Bell({ initial }: { initial: Notice[] }) {
  const [items, setItems] = useState(initial);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pull = async () => {
      if (document.visibilityState !== 'visible') return;
      try { const r = await fetch('/app/notifications', { cache: 'no-store' }); if (r.ok) setItems((await r.json()) as Notice[]); } catch { /* keep the last list */ }
    };
    const t = setInterval(pull, POLL_MS);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="bell" ref={box}>
      <button type="button" className="icon-btn" aria-haspopup="true" aria-expanded={open} aria-label={items.length ? `Notifications, ${items.length} need you` : 'Notifications, nothing new'} onClick={() => setOpen((o) => !o)}>
        <BellIcon size={19} aria-hidden="true" />{items.length > 0 && <b className="bell-n">{items.length}</b>}
      </button>
      {open && (
        <div className="bell-pop" role="region" aria-label="Notifications">
          <h2>Notifications</h2>
          {items.length === 0 ? <p className="bell-clear"><CheckCheck size={18} aria-hidden="true" />You are all caught up.</p> : (
            <ul>{items.map((n) => <li key={n.key}><Link href={n.href} onClick={() => setOpen(false)} className={n.tone === 'warn' ? 'warn' : undefined}><strong>{n.title}</strong><small>{n.detail}</small></Link></li>)}</ul>
          )}
        </div>
      )}
    </div>
  );
}
