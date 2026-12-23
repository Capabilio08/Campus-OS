// Skill decay: after 14 days with no learning and no proving, the main-role ELO drops 2 a day from the 15th day until the student is active again.
// Pure. Days are calendar days in India. Each student's clock starts
// when they finish their role assessment; there is nothing to configure.
export const GRACE_DAYS = 14;
export const POINTS_PER_DAY = 2;
/** decay never takes anyone below the rating every student starts with */
export const FLOOR_RATING = 400;
/** the notice turns into a warning this many days before the first loss */
export const WARN_DAYS = 5;
/** the day decay was introduced: whoever had already finished their assessment gets a fresh 14 days from here, never an immediate loss */
export const RELEASE_DAY = "2026-12-05";

const IST_MS = 5.5 * 3_600_000;
export const istDay = (at: Date): string => new Date(at.getTime() + IST_MS).toISOString().slice(0, 10);
const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

export interface DecayStatus {
  state: "off" | "safe" | "warning" | "decaying" | "floor";
  idleDays: number;
  /** days left before the first loss; 0 once losing */
  daysLeft: number;
}

/** The day a student's clock starts: their role assessment, or the release day for those who assessed before it. null: no role assessment yet. */
export const personalStartDay = (assessedAt: Date | null, releaseDay: string = RELEASE_DAY): string | null => {
  if (!assessedAt) return null;
  const assessed = istDay(assessedAt);
  return assessed > releaseDay ? assessed : releaseDay;
};

export function decayStatus(i: { lastActive: Date | null; startDay: string | null; now: Date; rating: number }): DecayStatus {
  const today = istDay(i.now);
  if (!i.startDay || today < i.startDay) return { state: "off", idleDays: 0, daysLeft: GRACE_DAYS };
  const active = i.lastActive ? istDay(i.lastActive) : i.startDay;
  const from = active > i.startDay ? active : i.startDay;
  const idleDays = Math.max(0, dayNumber(today) - dayNumber(from));
  const daysLeft = Math.max(0, GRACE_DAYS + 1 - idleDays);
  if (daysLeft > 0) return { state: daysLeft <= WARN_DAYS ? "warning" : "safe", idleDays, daysLeft };
  return { state: i.rating <= FLOOR_RATING ? "floor" : "decaying", idleDays, daysLeft: 0 };
}
