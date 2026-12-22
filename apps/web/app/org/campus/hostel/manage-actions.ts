"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { campusAdmin, fail, FormError, type FormState } from "@/lib/campus/auth";
import { campusTx } from "@/lib/campus/db";
import { roomNumbers } from "@/lib/campus/hostel";

const raw = (f: FormData) => Object.fromEntries([...f.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
const refresh = () => { revalidatePath("/org/campus/hostel", "layout"); revalidatePath("/org/campus"); };

/** A new hostel block, such as "A" for boys or "D" for girls. */
export async function addBlockAction(_: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({ name: z.string().trim().min(1, "Name the block").max(60), kind: z.enum(["boys", "girls", "mixed"]) }).parse(raw(f));
    const made = await campusTx(async (tx) => {
      if ((await tx.query("select 1 from hostel.blocks where college_id=$1 and lower(name)=lower($2)", [collegeId, i.name])).rowCount) throw new FormError(`There is already a block called ${i.name}.`);
      await tx.query("insert into hostel.blocks(college_id, name, kind) values ($1,$2,$3)", [collegeId, i.name, i.kind]);
      return i.name;
    });
    refresh();
    return { ok: `Block ${made} added. Now add its rooms.` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

/** Rooms for a block: a whole building at once (floors by rooms per floor) or one room. Room numbers that already exist are skipped. */
export async function addRoomsAction(_: FormState, f: FormData): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    const i = z.object({
      blockId: z.string().uuid("Choose a block"), mode: z.enum(["floors", "one"]), capacity: z.coerce.number().int().min(1, "A room holds at least 1 bed").max(12, "A room holds at most 12 beds"),
      floors: z.coerce.number().optional(), perFloor: z.coerce.number().optional(), ground: z.string().optional(), roomNo: z.string().trim().max(20).optional(),
    }).parse(raw(f));
    let rooms: string[];
    if (i.mode === "one") { if (!i.roomNo) throw new FormError("Enter the room number."); rooms = [i.roomNo]; }
    else { const r = roomNumbers({ floors: i.floors ?? 0, perFloor: i.perFloor ?? 0, groundFloor: i.ground === "on" }); if (!r.ok) throw new FormError(r.error); rooms = r.rooms; }
    const out = await campusTx(async (tx) => {
      const b = (await tx.query<{ name: string }>("select name from hostel.blocks where id=$1 and college_id=$2", [i.blockId, collegeId])).rows[0];
      if (!b) throw new FormError("That block was not found.");
      const res = await tx.query("insert into hostel.rooms(college_id, block_id, room_no, capacity) select $1, $2, r, $3 from unnest($4::text[]) r on conflict (block_id, room_no) do nothing", [collegeId, i.blockId, i.capacity, rooms]);
      return { block: b.name, added: res.rowCount ?? 0, skipped: rooms.length - (res.rowCount ?? 0) };
    });
    refresh();
    return { ok: `${out.added} room${out.added === 1 ? "" : "s"} added to block ${out.block}${out.skipped ? `. ${out.skipped} already existed and were left as they are.` : "."}` };
  } catch (e) { return e instanceof z.ZodError ? { error: e.issues[0].message } : fail(e); }
}

/** Remove a block, but only one with no rooms and no residents. */
export async function removeBlockAction(blockId: string): Promise<FormState> {
  try {
    const { collegeId } = await campusAdmin();
    await campusTx(async (tx) => {
      const b = (await tx.query<{ name: string }>("select name from hostel.blocks where id=$1 and college_id=$2", [z.string().uuid().parse(blockId), collegeId])).rows[0];
      if (!b) throw new FormError("That block was not found.");
      if ((await tx.query("select 1 from hostel.rooms where block_id=$1 limit 1", [blockId])).rowCount) throw new FormError(`Block ${b.name} still has rooms. A block with rooms cannot be removed.`);
      if ((await tx.query("select 1 from campus.student_services where college_id=$1 and residence='hostel' and hostel_block=$2 limit 1", [collegeId, b.name])).rowCount) throw new FormError(`Residents are still placed in block ${b.name}.`);
      await tx.query("delete from hostel.blocks where id=$1", [blockId]);
    });
    refresh();
    return { ok: "Block removed." };
  } catch (e) { return fail(e); }
}
