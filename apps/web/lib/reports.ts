export const STATUS = {
  draft: { label: 'Being prepared', tone: 'info' },
  in_review: { label: 'In review', tone: 'warn' },
  approved: { label: 'Approved', tone: 'good' },
  submitted: { label: 'Filed', tone: 'done' },
} as const;

export function daysUntil(iso: string, now = new Date()): number {
  const t = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  return Math.round((t - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}
export const niceDate = (iso: string): string => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
