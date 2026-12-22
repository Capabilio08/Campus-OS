// Many uploaded syllabi name their units "Unit 3" or "Lesson". The topics underneath are real, so a generic title is shown as
// the unit number plus its first topics: "Unit 3: Bayes Theorem Representation, Brute force Concept Learning".

const GENERIC = /^\s*(unit|lesson|module|chapter|part|section)\s*[-–:.]?\s*([0-9]+|[ivxIVX]+)?\s*[-–:.]?\s*$/i;

export const isGenericUnitTitle = (title: string | null | undefined): boolean => !title || title.trim() === "" || GENERIC.test(title);

const clip = (s: string, n = 56) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

/** Pure. The title to show: the real one when there is one, otherwise the first topics (at most two), or the original when there are none. */
export function displayUnitTitle(title: string, topics: readonly string[]): string {
  if (!isGenericUnitTitle(title)) return title.trim();
  const first = topics.map((t) => t.trim()).filter(Boolean).slice(0, 2).map((t) => clip(t.replace(/[.;:,\s]+$/, "")));
  if (first.length === 0) return title.trim() || "Untitled unit";
  return topics.length > 2 ? `${first.join(", ")} and more` : first.join(", ");
}
