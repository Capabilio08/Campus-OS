'use client';

import { useEffect, useId, useState } from 'react';

interface Student {
  id: string; full_name: string; admission_no: string; roll_no: string | null; program_name: string;
  residence: string | null; hostel_block: string | null; room_no: string | null; transport: string | null; bus_route: string | null; bus_stop: string | null;
}

const where = (s: Student): string => [
  s.residence === 'hostel' ? `Hostel ${s.hostel_block} ${s.room_no}` : s.residence === 'day_scholar' ? 'Day scholar' : 'Stay not recorded',
  s.transport === 'college_bus' ? `${s.bus_route}, ${s.bus_stop}` : s.transport === 'own_vehicle' ? 'Own vehicle' : 'No bus',
].join(' · ');

/** Search for a student by name, admission number or roll number. The chosen student's id goes in a hidden field named `name`. */
export function StudentPicker({ name = 'studentId', label = 'Student' }: { name?: string; label?: string }) {
  const list = useId();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<Student | null>(null);
  const [options, setOptions] = useState<Student[]>([]);
  const [open, setOpen] = useState(false);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (picked || text.trim().length < 2) { setOptions([]); setSearched(false); return; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/app/campus/students?q=${encodeURIComponent(text.trim())}`, { signal: ctl.signal });
        if (r.ok) { setOptions((await r.json()) as Student[]); setSearched(true); setOpen(true); }
      } catch { /* aborted or offline: keep the old list */ }
    }, 200);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [text, picked]);

  const choose = (s: Student) => { setText(`${s.full_name} · ${s.admission_no}`); setPicked(s); setOpen(false); };

  return (
    <label className="picker">{label}
      <input type="hidden" name={name} value={picked?.id ?? ''} />
      <input value={text} placeholder="Type a name, admission or roll number" autoComplete="off" role="combobox" aria-expanded={open} aria-controls={list} aria-autocomplete="list"
        onChange={(e) => { setText(e.target.value); setPicked(null); }} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {picked && <small className="picker-note">{picked.program_name} · {where(picked)}</small>}
      {open && searched && (
        <ul id={list} role="listbox" className="picker-list">
          {options.length === 0 && <li className="picker-note" style={{ padding: '.5rem .65rem' }}>No student matches “{text.trim()}”.</li>}
          {options.map((s) => (
            <li key={s.id} role="option" aria-selected={picked?.id === s.id}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(s)}>
                <strong>{s.full_name}</strong><span>{s.admission_no}{s.roll_no ? ` · Roll ${s.roll_no}` : ''} · {s.program_name}</span><span>{where(s)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </label>
  );
}
