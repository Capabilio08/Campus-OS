'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

interface Match { userId: string; name: string; roles: string[]; employeeNo: string | null; designation: string | null; department: string | null; email: string | null; phoneTail: string | null; status: string }
const DELAY_MS = 220; const MIN_CHARS = 2;

/** A name field that shows who is already in the college while you type, so the same person is not added twice. */
export function NameLookup({ name, label, required, placeholder, initial = '' }: { name: string; label: string; required?: boolean; placeholder?: string; initial?: string }) {
  const [text, setText] = useState(initial); const [found, setFound] = useState<Match[]>([]); const [busy, setBusy] = useState(false); const [open, setOpen] = useState(true);
  const seq = useRef(0); const listId = useId();
  useEffect(() => {
    const q = text.trim();
    if (q.length < MIN_CHARS) { setFound([]); setBusy(false); return; }
    const mine = ++seq.current; setBusy(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/app/members/lookup?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
        const rows = r.ok ? ((await r.json()) as Match[]) : [];
        if (mine === seq.current) setFound(rows);
      } catch { if (mine === seq.current) setFound([]); } finally { if (mine === seq.current) setBusy(false); }
    }, DELAY_MS);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <div className="nl">
      <label>{label}<input name={name} value={text} onChange={(e) => { setText(e.target.value); setOpen(true); }} required={required} maxLength={120} autoComplete="off" placeholder={placeholder}
        aria-controls={listId} aria-expanded={open && found.length > 0} /></label>
      <div id={listId} className="nl-box" role="region" aria-live="polite" hidden={!open || (found.length === 0 && !busy)}>
        {busy && found.length === 0 ? <p className="nl-note">Checking who is already here…</p> : found.length > 0 && (
          <>
            <p className="nl-note"><b>Already in the college.</b> Is this the same person? Open them instead of adding again.</p>
            <ul>{found.map((m) => (
              <li key={m.userId}><Link href={`/app/members/${m.userId}`}>
                <b>{m.name}</b>
                <span>{[m.roles.join(', '), m.designation, m.department].filter(Boolean).join(' · ') || 'No role yet'}</span>
                <small>{[m.employeeNo, m.phoneTail ? `mobile ends ${m.phoneTail}` : null, m.email].filter(Boolean).join(' · ')}{m.status !== 'active' ? ` · ${m.status}` : ''}</small></Link></li>))}</ul>
            <button type="button" className="nl-x" onClick={() => setOpen(false)}>This is someone new</button>
          </>)}
      </div>
    </div>
  );
}
