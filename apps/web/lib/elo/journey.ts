// The numbers behind the ELO & Decay tab. Pure.
import { FLOOR_RATING, GRACE_DAYS, POINTS_PER_DAY } from "./decay";

export interface RatingEvent { at: string; source: "ASSESSMENT" | "ARENA" | "DECAY"; change: number; rating: number; reason: string | null }

/** The rating on each of the next `days` days if the student does nothing from now, having already been idle `idleDays`. Index 0 is today. */
export function forecast(rating: number, idleDays: number, days: number): number[] {
  const out = [rating];
  for (let d = 1; d <= days; d++) {
    const last = out[d - 1];
    out.push(idleDays + d > GRACE_DAYS && last > FLOOR_RATING ? Math.max(FLOOR_RATING, last - POINTS_PER_DAY) : last);
  }
  return out;
}

export function summarise(events: readonly RatingEvent[], current: number) {
  const sum = (list: readonly RatingEvent[]) => list.reduce((n, e) => n + e.change, 0);
  return {
    best: Math.max(current, ...events.map((e) => e.rating)),
    gained: sum(events.filter((e) => e.change > 0)),
    lost: sum(events.filter((e) => e.change < 0)),
    decayed: sum(events.filter((e) => e.source === "DECAY")),
  };
}
