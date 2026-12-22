/** Hostel rules: how rooms are numbered when a block is set up, and what a hostel complaint must look like. */
export const MAX_ROOMS_AT_ONCE = 600;
export const COMPLAINT_CATEGORIES = ["room", "maintenance", "mess", "other"] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

/** Floor 1 with 5 rooms gives 101 to 105; floor 2 gives 201 to 205. A ground floor is floor 0 and gives 001 to 005. */
export function roomNumbers(opts: { floors: number; perFloor: number; groundFloor?: boolean }): { ok: true; rooms: string[] } | { ok: false; error: string } {
  const { floors, perFloor } = opts;
  if (!Number.isInteger(floors) || floors < 1 || floors > 12) return { ok: false, error: "Floors must be a whole number from 1 to 12." };
  if (!Number.isInteger(perFloor) || perFloor < 1 || perFloor > 99) return { ok: false, error: "Rooms per floor must be a whole number from 1 to 99." };
  if (floors * perFloor > MAX_ROOMS_AT_ONCE) return { ok: false, error: `That would make more than ${MAX_ROOMS_AT_ONCE} rooms at once. Add them in smaller batches.` };
  const first = opts.groundFloor ? 0 : 1, rooms: string[] = [];
  for (let f = first; f < first + floors; f++) for (let n = 1; n <= perFloor; n++) rooms.push(`${f}${String(n).padStart(2, "0")}`);
  return { ok: true, rooms };
}

export function checkComplaint(category: string, body: string): { ok: true; category: ComplaintCategory; body: string } | { ok: false; error: string } {
  if (!(COMPLAINT_CATEGORIES as readonly string[]).includes(category)) return { ok: false, error: "Choose what the problem is about." };
  const text = body.trim().replace(/\s+/g, " ");
  if (text.length < 5) return { ok: false, error: "Describe the problem in a few words." };
  if (text.length > 500) return { ok: false, error: "Keep the description under 500 characters." };
  return { ok: true, category: category as ComplaintCategory, body: text };
}
