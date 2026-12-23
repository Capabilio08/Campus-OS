import type { ReactNode } from 'react';

export function Tiles({ items }: { items: { label: string; value: ReactNode; hint?: string }[] }) {
  return (
    <dl className="tiles">
      {items.map((t) => (
        <div key={t.label}><dt>{t.label}</dt><dd>{t.value}</dd>{t.hint && <small>{t.hint}</small>}</div>
      ))}
    </dl>
  );
}

/** Horizontal bars, scaled to the largest value (or to `max` when given). Plain HTML, readable by screen readers. */
export function BarList({ rows, max, empty }: { rows: { label: string; value: number; note?: string }[]; max?: number; empty?: string }) {
  if (rows.length === 0) return <p className="empty">{empty ?? 'Nothing to show yet.'}</p>;
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.label}>
          <span className="bar-label">{r.label}</span>
          <span className="bar-track" aria-hidden="true"><span className="bar-fill" style={{ width: `${Math.min(100, (r.value / top) * 100)}%` }} /></span>
          <span className="bar-value">{r.value}{r.note ? <small> {r.note}</small> : null}</span>
        </li>
      ))}
    </ul>
  );
}

export function Panel({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return <section className={wide ? 'panel panel-wide' : 'panel'}><h2>{title}</h2>{children}</section>;
}

export function Recent({ items, empty }: { items: { primary: string; secondary: string }[]; empty?: string }) {
  if (items.length === 0) return <p className="empty">{empty ?? 'Nothing yet.'}</p>;
  return <ul className="recent">{items.map((i, k) => <li key={k}><strong>{i.primary}</strong><span>{i.secondary}</span></li>)}</ul>;
}

export function NoAccess({ title }: { title: string }) {
  return <div className="page"><h1>{title}</h1><p className="notice" role="status">Your role cannot view this dashboard. Ask an administrator.</p></div>;
}

export function Unavailable({ title, message }: { title: string; message: string | null }) {
  return <div className="page"><h1>{title}</h1><p className="notice notice-error" role="alert">{message ?? 'The college service is not reachable. Try again in a moment.'}</p></div>;
}

export const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
