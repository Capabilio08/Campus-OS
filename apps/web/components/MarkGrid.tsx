'use client';

import { TableSearch } from './TableSearch';
import { useState } from 'react';

interface Row { id: string; admission_no: string; full_name: string; mid1: number | null; mid2: number | null; lab: number | null }

const num = (v: string): number | null => (v.trim() === '' ? null : Number(v));
const bad = (v: number | null, max: number) => v !== null && (Number.isNaN(v) || v < 0 || v > max || (v * 2) % 1 !== 0);

/** The mark entry grid. Totals, progress and mistakes show as you type. */
export function MarkGrid({ students, isLab, limits, action, fields }: { students: Row[]; isLab: boolean; limits: { mid: number; lab: number }; action: (f: FormData) => Promise<void>; fields: Record<string, string> }) {
  const [rows, setRows] = useState(students.map((s) => ({ id: s.id, a: s.mid1?.toString() ?? '', b: s.mid2?.toString() ?? '', l: s.lab?.toString() ?? '' })));
  const set = (i: number, k: 'a' | 'b' | 'l', v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const parsed = rows.map((r) => ({ id: r.id, mid1: num(r.a), mid2: num(r.b), lab: num(r.l) }));
  const complete = parsed.filter((p) => (isLab ? p.lab !== null : p.mid1 !== null && p.mid2 !== null));
  const invalid = parsed.some((p) => bad(p.mid1, limits.mid) || bad(p.mid2, limits.mid) || bad(p.lab, limits.lab));
  const total = (p: typeof parsed[number]) => (isLab ? p.lab : p.mid1 === null || p.mid2 === null ? null : Math.round(((p.mid1 + p.mid2) / (2 * limits.mid)) * 300) / 10);
  const totals = parsed.map(total).filter((t): t is number => t !== null);
  const avg = totals.length ? Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 10) / 10 : null;
  const payload = JSON.stringify(parsed.map((p) => ({ studentId: p.id, mid1: p.mid1, mid2: p.mid2, lab: p.lab })));
  return (
    <form action={action}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}<input type="hidden" name="payload" value={payload} />
      <div className="roll-bar" role="status" aria-live="polite">
        <div><strong>{complete.length} of {students.length} entered</strong><br /><small>{avg === null ? 'Class average appears as you enter marks.' : `Class average ${avg} out of 30`}{invalid ? ' · fix the marks in red' : ''}</small></div>
        <span className="gbar" aria-hidden="true" style={{ flex: 1, minWidth: '6rem' }}><span style={{ width: `${students.length ? (complete.length / students.length) * 100 : 0}%` }} /></span>
        <span className="roll-actions">
          <button className="btn small ghost" type="submit" name="intent" value="draft" disabled={invalid}>Save draft</button>
          <button className="btn" type="submit" name="intent" value="submit" disabled={invalid || complete.length < students.length} title={complete.length < students.length ? 'Enter every mark first' : 'Send to your head of department'}>Submit to head of department</button>
        </span>
      </div>
      <TableSearch target="mark-entry" placeholder="Find a student in this class" />
      <div className="table-wrap" id="mark-entry"><table className="table marks">
        <thead><tr><th>Student</th>{isLab ? <th className="num">Lab internal (/{limits.lab})</th> : <><th className="num">Mid-1 (/{limits.mid})</th><th className="num">Mid-2 (/{limits.mid})</th></>}<th className="num">Internal (/30)</th></tr></thead>
        <tbody>{students.map((s, i) => {
          const r = rows[i]!; const p = parsed[i]!; const t = total(p);
          return (
            <tr key={s.id}><td><strong>{s.full_name}</strong><br /><small>{s.admission_no}</small></td>
              {isLab ? <td className="num"><input inputMode="decimal" value={r.l} onChange={(e) => set(i, 'l', e.target.value)} className={bad(p.lab, limits.lab) ? 'mk bad' : 'mk'} aria-label={`Lab internal for ${s.full_name}`} /></td> : (
                <>
                  <td className="num"><input inputMode="decimal" value={r.a} onChange={(e) => set(i, 'a', e.target.value)} className={bad(p.mid1, limits.mid) ? 'mk bad' : 'mk'} aria-label={`Mid-1 for ${s.full_name}`} /></td>
                  <td className="num"><input inputMode="decimal" value={r.b} onChange={(e) => set(i, 'b', e.target.value)} className={bad(p.mid2, limits.mid) ? 'mk bad' : 'mk'} aria-label={`Mid-2 for ${s.full_name}`} /></td>
                </>)}
              <td className="num"><b>{t === null ? '-' : t}</b></td></tr>
          );
        })}</tbody></table></div>
      <p className="gmeta" style={{ marginTop: '.6rem' }}>Marks go in halves (12.5). Use 0 for a student who was absent. A sheet cannot be changed after you submit it, unless your head of department sends it back.</p>
    </form>
  );
}
