// Active learning time. Not login times: a minute counts only when a learning page is open, visible and has been used recently.

export const PING_SECONDS = 60;
/** A ping sooner than this after the last one is ignored, so two tabs or a script cannot count time twice. */
export const MIN_GAP_SECONDS = 50;
/** With no key press, scroll or pointer movement for this long, the page stops counting. */
export const IDLE_AFTER_SECONDS = 180;
export const MAX_MINUTES_PER_DAY = 600;

/** Pure. Whether the browser should count this minute. */
export const countsNow = (visible: boolean, secondsSinceInput: number): boolean => visible && secondsSinceInput < IDLE_AFTER_SECONDS;

/** Pure. The server's decision for a ping: the new minute count, or null when it is too soon or the day is full. */
export function nextMinutes(current: { minutes: number; lastPingAt: string } | null, now: Date): number | null {
  if (!current) return 1;
  if (now.getTime() - new Date(current.lastPingAt).getTime() < MIN_GAP_SECONDS * 1000) return null;
  return current.minutes >= MAX_MINUTES_PER_DAY ? null : current.minutes + 1;
}

/** Pure. The calendar day in India, where these colleges are. */
export const dayInIndia = (now: Date = new Date()): string => new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
