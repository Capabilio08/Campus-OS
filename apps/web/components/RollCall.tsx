'use client';

import { useState } from 'react';

interface Student { id: string; admission_no: string; full_name: string; present?: boolean; away?: 'leave' | 'on_duty' | null }

/** Tap a student to mark them absent. The count and percentage update as you tap. */
export function RollCall({ students, action, fields }: { students: Student[]; action: (f: FormData) => Promise<void>; fields: Record<string, string> }) {
  const [absent, setAbsent] = useState<ReadonlySet<string>>(() => new Set(students.filter((s) => s.present === false).map((s) => s.id)));
  const toggle = (id: string) => setAbsent((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const present = students.length - absent.size;
  const pct = students.length ? Math.round((present / students.length) * 1000) / 10 : 0;
  return (
    <form action={action}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {[...absent].map((id) => <input key={id} type="hidden" name="absent" value={id} />)}
      <div className="roll-bar" role="status" aria-live="polite">
        <div className="ring" style={{ '--p': pct } as React.CSSProperties}><b>{pct}%</b></div>
        <div><strong>{present} present</strong> · <span className={absent.size ? 'bad' : ''}>{absent.size} absent</span><br /><small>Tap a student to mark absent. Everyone else is present.</small></div>
        <span className="roll-actions">
          <button type="button" className="btn small ghost" onClick={() => setAbsent(new Set())}>Everyone present</button>
          <button className="btn" type="submit">Submit attendance</button>
        </span>
      </div>
      <div className="tiles-roll">
        {students.map((s) => {
          const out = absent.has(s.id);
          return (
            <button key={s.id} type="button" className={out ? 'tile-s out' : 'tile-s'} aria-pressed={out} onClick={() => toggle(s.id)}>
              <span className="tile-av" aria-hidden="true">{s.full_name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
              <span><strong>{s.full_name}</strong><small>{s.admission_no}{s.away ? ` · ${s.away === 'on_duty' ? 'on duty (approved)' : 'on leave (approved)'}` : ''}</small></span>
              <em>{out ? 'Absent' : 'Present'}</em>
            </button>
          );
        })}
      </div>
    </form>
  );
}
