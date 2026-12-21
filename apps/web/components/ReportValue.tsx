import { TableEditor } from './TableEditor';

export interface Col { key: string; label: string }
export type Auto = string | number | { columns: Col[]; rows: Record<string, string | number>[] };
export interface Field { key: string; label: string; kind: 'auto' | 'text' | 'longtext' | 'number' | 'table'; auto?: string; columns?: Col[]; hint?: string }

function AutoTable({ v }: { v: { columns: Col[]; rows: Record<string, string | number>[] } }) {
  if (v.rows.length === 0) return <p className="rp-empty">Nothing recorded in Campus OS for this year.</p>;
  return <div className="table-wrap"><table className="table"><thead><tr>{v.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
    <tbody>{v.rows.map((r, i) => <tr key={i}>{v.columns.map((c) => <td key={c.key} className={typeof r[c.key] === 'number' ? 'num' : undefined}>{typeof r[c.key] === 'number' ? Number(r[c.key]).toLocaleString('en-IN') : r[c.key]}</td>)}</tr>)}</tbody></table></div>;
}

/** One field of a report: worked out by Campus OS (read-only), or typed by a person (when the report is still a draft). */
export function ReportValue({ field: f, auto, value, editable }: { field: Field; auto?: Auto; value: unknown; editable: boolean }) {
  if (f.kind === 'auto') {
    return (
      <div className="rp-f wide"><p className="rp-fl">{f.label} <span className="rp-tag">from Campus OS</span></p>
        {auto === undefined ? <p className="rp-empty">Not available.</p> : typeof auto === 'object' ? <AutoTable v={auto} /> : <p className="rp-av">{typeof auto === 'number' ? auto.toLocaleString('en-IN') : auto || '-'}</p>}</div>
    );
  }
  if (f.kind === 'table') {
    const rows = Array.isArray(value) ? (value as Record<string, string>[]) : []; const cols = f.columns!;
    return (
      <div className="rp-f wide"><p className="rp-fl">{f.label}</p>{f.hint && <p className="rp-hint">{f.hint}</p>}
        {editable ? <TableEditor name={f.key} columns={cols} initial={rows} /> : rows.length === 0 ? <p className="rp-empty">Nothing entered.</p> : (
          <div className="table-wrap"><table className="table"><thead><tr>{cols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.key}>{r[c.key]}</td>)}</tr>)}</tbody></table></div>)}
      </div>
    );
  }
  const val = value == null ? '' : String(value); const id = `f-${f.key}`;
  if (!editable) return <div className={`rp-f${f.kind === 'longtext' ? ' wide' : ''}`}><p className="rp-fl">{f.label}</p><p className={val ? 'rp-av' : 'rp-empty'}>{val || 'Not answered.'}</p></div>;
  return (
    <div className={`rp-f${f.kind === 'longtext' ? ' wide' : ''}`}><label htmlFor={id} className="rp-fl">{f.label}</label>{f.hint && <p className="rp-hint">{f.hint}</p>}
      {f.kind === 'longtext' ? <textarea id={id} name={`v:${f.key}`} defaultValue={val} rows={4} maxLength={4000} /> : <input id={id} name={`v:${f.key}`} defaultValue={val} type={f.kind === 'number' ? 'number' : 'text'} min={f.kind === 'number' ? 0 : undefined} maxLength={300} />}</div>
  );
}
