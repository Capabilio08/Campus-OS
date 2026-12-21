'use client';

import { useEffect, useId, useState } from 'react';

interface Person { id: string; full_name: string; designation: string; employee_no: string; phone: string | null; phone_tail: string | null }

/** The Driver and Driver phone fields. Typing a name offers matching non-teaching staff; choosing one fills in the mobile number and links the route to their staff record. A name that is not on the staff list can still be typed with its number. */
export function DriverPicker() {
  const list = useId();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [picked, setPicked] = useState<Person | null>(null);
  const [options, setOptions] = useState<Person[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (picked || name.trim().length < 2) { setOptions([]); return; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/app/transport/people?q=${encodeURIComponent(name.trim())}`, { signal: ctl.signal });
        if (r.ok) { setOptions((await r.json()) as Person[]); setOpen(true); }
      } catch { /* aborted or offline: keep the old list */ }
    }, 200);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [name, picked]);

  const choose = (p: Person) => { setName(p.full_name); setPhone(p.phone ?? ''); setPicked(p); setOpen(false); };

  return (
    <>
      <label className="picker">Driver
        <input type="hidden" name="driverStaffId" value={picked?.id ?? ''} />
        <input name="driverName" maxLength={80} value={name} autoComplete="off" role="combobox" aria-expanded={open && options.length > 0} aria-controls={list} aria-autocomplete="list"
          onChange={(e) => { setName(e.target.value); setPicked(null); }} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }} onBlur={() => setTimeout(() => setOpen(false), 150)} />
        {open && options.length > 0 && (
          <ul id={list} role="listbox" className="picker-list">
            {options.map((p) => (
              <li key={p.id} role="option" aria-selected={picked?.id === p.id}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(p)}>
                  <strong>{p.full_name}</strong><span>{p.designation} · {p.employee_no}{p.phone ? ` · ${p.phone}` : p.phone_tail ? ` · mobile ending ${p.phone_tail}` : ' · no mobile on record'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </label>
      <label>Driver phone
        <input name="driverPhone" maxLength={20} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        {picked && <small className="picker-note">{picked.phone ? `From ${picked.full_name}’s staff record. If it changes, the route follows.` : picked.phone_tail ? `${picked.full_name}’s number is not shown here (staff privacy). Type the number the route should use` : `${picked.full_name} has no mobile on record: type it here`}</small>}
      </label>
    </>
  );
}
