import type { CSSProperties, ReactNode } from 'react';
import { NoAccess, Unavailable } from './insights';
import { api } from '../lib/api';
import { getCollege } from '../lib/context';

export interface Loaded<T> { college: string; data: T }

/** Loads one API path for the signed-in college. Returns a ready-made page when there is no college, no access or the service is down. */
export async function load<T>(title: string, path: string): Promise<Loaded<T> | { page: ReactNode }> {
  const college = await getCollege();
  if (!college) return { page: <Unavailable title={title} message="No college is linked to your account." /> };
  const res = await api<T>(path, { collegeId: college.collegeId });
  if (res.status === 403) return { page: <NoAccess title={title} /> };
  if (!res.data) return { page: <Unavailable title={title} message={res.message} /> };
  return { college: college.collegeId, data: res.data };
}
export const isPage = <T,>(x: Loaded<T> | { page: ReactNode }): x is { page: ReactNode } => 'page' in x;

export const hue = (h: string): CSSProperties => ({ '--h': h }) as CSSProperties;

/** A row of big-number cards. */
export function Stats({ items }: { items: { label: string; value: ReactNode; hint?: string; hue?: string }[] }) {
  return (
    <div className="gcards">
      {items.map((i) => (
        <div key={i.label} className="gcard" style={hue(i.hue ?? '#4361ee')}>
          <span className="stack"><span className="gmeta">{i.label}</span><span className="gnum">{i.value}</span>{i.hint && <span className="gmeta">{i.hint}</span>}</span>
        </div>
      ))}
    </div>
  );
}

export function Bar({ value, max = 100, color }: { value: number; max?: number; color?: string }) {
  return <span className="gbar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, (value / (max || 1)) * 100))}%`, background: color }} /></span>;
}

/** A card holding a titled list of label / bar / value rows. */
export function BarCard({ title, rows, unit = '', max, color, empty }: { title: string; rows: { label: string; value: number; note?: string }[]; unit?: string; max?: number; color?: string; empty?: string }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="gcard" style={hue(color ?? '#4361ee')} aria-label={title}>
      <div className="stack">
        <h3 className="gt">{title}</h3>
        {rows.length === 0 ? <p className="gmeta">{empty ?? 'Nothing to show yet.'}</p> : (
          <ul className="brows">{rows.map((r) => (
            <li key={r.label}><span className="brow-l">{r.label}</span><Bar value={r.value} max={top} color={color} /><span className="brow-v">{r.value.toLocaleString('en-IN')}{unit}{r.note ? <small> {r.note}</small> : null}</span></li>
          ))}</ul>
        )}
      </div>
    </section>
  );
}

export function Flash({ ok, error }: { ok?: string; error?: string }) {
  return <>{ok && <p className="notice" role="status">{ok}</p>}{error && <p className="notice notice-error" role="alert">{error}</p>}</>;
}

export function Chip({ children, tone }: { children: ReactNode; tone?: 'good' | 'warn' | 'bad' | 'info' }) {
  return <span className={`chip${tone ? ` chip-${tone}` : ''}`}>{children}</span>;
}
