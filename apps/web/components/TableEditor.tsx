'use client';

import { Plus, X } from 'lucide-react';
import { useState } from 'react';

interface Col { key: string; label: string }
type Row = Record<string, string>;
const MAX_ROWS = 200; const START_ROWS = 3;
const blank = (cols: Col[]): Row => Object.fromEntries(cols.map((c) => [c.key, '']));

/** A table a person fills in. Starts with a few rows, and rows can be added or removed as needed. */
export function TableEditor({ name, columns, initial, noun = 'row' }: { name: string; columns: Col[]; initial: Row[]; noun?: string }) {
  const [rows, setRows] = useState<Row[]>(() => [...initial, ...Array.from({ length: Math.max(0, START_ROWS - initial.length) }, () => blank(columns))]);
  const set = (i: number, key: string, v: string) => setRows((r) => r.map((x, k) => (k === i ? { ...x, [key]: v } : x)));
  return (
    <div className="rp-te">
      <div className="table-wrap">
        <table className="table rp-edit">
          <thead><tr><th className="rp-n">#</th>{columns.map((c) => <th key={c.key}>{c.label}</th>)}<th className="rp-x"><span className="sr-only">Remove</span></th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}><td className="rp-n">{i + 1}</td>
              {columns.map((c) => <td key={c.key}><input name={`t:${name}:${i}:${c.key}`} value={r[c.key] ?? ''} onChange={(e) => set(i, c.key, e.target.value)} maxLength={200} aria-label={`${c.label}, ${noun} ${i + 1}`} /></td>)}
              <td className="rp-x"><button type="button" className="rp-rm" onClick={() => setRows((x) => x.filter((_, k) => k !== i))} aria-label={`Remove ${noun} ${i + 1}`}><X size={16} aria-hidden="true" /></button></td></tr>
          ))}</tbody>
        </table>
      </div>
      <input type="hidden" name={`rows:${name}`} value={rows.length} />
      <div className="rp-te-bar">
        <button type="button" className="btn small ghost" disabled={rows.length >= MAX_ROWS} onClick={() => setRows((r) => [...r, blank(columns)])}><Plus size={15} aria-hidden="true" /> Add {noun}</button>
        <button type="button" className="btn small ghost" disabled={rows.length + 5 > MAX_ROWS} onClick={() => setRows((r) => [...r, ...Array.from({ length: 5 }, () => blank(columns))])}>Add 5 more</button>
        <span className="rp-hint">{rows.length} {rows.length === 1 ? noun : `${noun}s`}. Empty rows are left out when you save.</span>
      </div>
    </div>
  );
}
