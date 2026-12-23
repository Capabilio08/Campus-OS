'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

interface Result {
  students: { id: string; admission_no: string; roll_no: string | null; status?: string; full_name: string; program_name: string; year_of_study: number }[];
  staff: { id: string; employee_no: string; full_name: string; designation: string; kind: string; department_code: string | null }[];
}

/** Header search: type two letters of a name, admission number, employee number or phone, and jump straight to the person. */
export function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Result | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) { setRes(null); return; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await fetch(`/app/search/suggest?q=${encodeURIComponent(q.trim())}`, { signal: ctl.signal });
        setRes(r.ok ? ((await r.json()) as Result) : null);
      } catch { /* aborted or offline: keep the old list */ } finally { setBusy(false); }
    }, 200);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  useEffect(() => {
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);

  const none = res && res.students.length === 0 && res.staff.length === 0;
  const close = () => { setOpen(false); setQ(''); };
  return (
    <form ref={box} className="gsearch" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim().length >= 2) { setOpen(false); router.push(`/app/search?q=${encodeURIComponent(q.trim())}`); } }}>
      <label className="sr-only" htmlFor="gsearch-input">Search students and staff</label>
      <input id="gsearch-input" type="search" value={q} placeholder="Search a student or staff member" autoComplete="off"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }} />
      {open && q.trim().length >= 2 && (
        <div className="gsearch-pop" role="listbox" aria-label="Search results">
          {busy && !res && <p className="gsearch-note">Searching…</p>}
          {none && <p className="gsearch-note">No one matches “{q.trim()}”.</p>}
          {res && res.students.length > 0 && <>
            <h3>Students</h3>
            <ul>{res.students.map((s) => (
              <li key={s.id}><Link href={`/app/students/${s.id}`} onClick={close}><strong>{s.full_name}{s.status && s.status !== 'active' ? ` (${s.status})` : ''}</strong><span>{s.roll_no ? `${s.roll_no} · ` : ''}{s.admission_no} · {s.program_name} · year {s.year_of_study}</span></Link></li>
            ))}</ul>
          </>}
          {res && res.staff.length > 0 && <>
            <h3>Staff</h3>
            <ul>{res.staff.map((s) => (
              <li key={s.id}><Link href={s.kind === 'teaching' ? `/app/hr/faculty/${s.id}` : `/app/search?q=${encodeURIComponent(s.employee_no)}`} onClick={close}><strong>{s.full_name}</strong><span>{s.employee_no} · {s.designation}{s.department_code ? ` · ${s.department_code}` : ''}</span></Link></li>
            ))}</ul>
          </>}
          {res && !none && <Link className="gsearch-all" href={`/app/search?q=${encodeURIComponent(q.trim())}`} onClick={close}>See all results</Link>}
        </div>
      )}
    </form>
  );
}
