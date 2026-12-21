import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { notFound, studentByAdmission } from './common';

export interface BlockCard { id: string; name: string; kind: string; rooms: number; capacity: number; occupied: number }

const BLOCKS = `select b.id, b.name, b.kind,
  (select count(*)::int from hostel.rooms r where r.block_id = b.id) as rooms,
  (select coalesce(sum(r.capacity), 0)::int from hostel.rooms r where r.block_id = b.id) as capacity,
  (select count(*)::int from campus.student_services ss where ss.hostel_block = b.name and ss.residence = 'hostel') as occupied
  from hostel.blocks b`;

export interface HostelDashboard { blocks: BlockCard[]; residents: number; vacancies: number; openComplaints: number; recentComplaints: Complaint[] }
export interface Complaint { id: string; category: string; body: string; status: string; created_at: string; resolved_at: string | null; full_name: string | null; admission_no: string | null }

export async function listComplaints(tx: Tx, status?: string): Promise<Complaint[]> {
  const params: unknown[] = []; let w = '';
  if (status === 'open' || status === 'resolved') { params.push(status); w = 'where c.status = $1'; }
  return (await tx.query<Complaint>(
    `select c.id, c.category, c.body, c.status, c.created_at::text, c.resolved_at::text, s.full_name, s.admission_no
       from hostel.complaints c left join sis.students s on s.id = c.student_id ${w} order by (c.status = 'open') desc, c.created_at desc limit 100`, params)).rows;
}

export async function hostelDashboard(tx: Tx): Promise<HostelDashboard> {
  const blocks = (await tx.query<BlockCard>(`${BLOCKS} order by b.name`)).rows;
  const open = (await tx.query<{ n: number }>(`select count(*)::int as n from hostel.complaints where status = 'open'`)).rows[0]!.n;
  const residents = blocks.reduce((n, b) => n + b.occupied, 0);
  return { blocks, residents, vacancies: blocks.reduce((n, b) => n + Math.max(0, b.capacity - b.occupied), 0), openComplaints: open, recentComplaints: (await listComplaints(tx, 'open')).slice(0, 5) };
}

export interface BlockDetail extends BlockCard { roomList: { id: string; room_no: string; capacity: number; occupants: { id: string; full_name: string; admission_no: string; roll_no: string | null }[] }[] }

export async function blockDetail(tx: Tx, id: string, f: { q?: string } = {}): Promise<BlockDetail> {
  const b = (await tx.query<BlockCard>(`${BLOCKS} where b.id = $1`, [id])).rows[0] ?? notFound('Block');
  const rooms = (await tx.query<{ id: string; room_no: string; capacity: number }>(`select id, room_no, capacity from hostel.rooms where block_id = $1 order by length(room_no), room_no`, [id])).rows;
  const term = f.q?.trim();
  const people = (await tx.query<{ room_no: string; id: string; full_name: string; admission_no: string; roll_no: string | null }>(
    `select ss.room_no, st.id, st.full_name, st.admission_no, st.roll_no from campus.student_services ss join sis.students st on st.id = ss.student_id
      where ss.hostel_block = $1 and ss.residence = 'hostel' ${term ? 'and (st.full_name ilike $2 or st.admission_no ilike $2 or st.roll_no ilike $2 or ss.room_no ilike $2)' : ''}
      order by st.admission_no`, term ? [b.name, `%${term.replace(/[%_\\]/g, '\\$&')}%`] : [b.name])).rows;
  const withPeople = rooms.map((r) => ({ ...r, occupants: people.filter((p) => p.room_no === r.room_no).map(({ room_no: _r, ...p }) => p) }));
  // while searching, show only the rooms that have a match
  return { ...b, roomList: term ? withPeople.filter((r) => r.occupants.length > 0) : withPeople };
}

export interface MessCell { weekday: number; meal: string; items: string }
export async function messMenu(tx: Tx): Promise<MessCell[]> {
  return (await tx.query<MessCell>(`select weekday::int, meal, items from hostel.mess_menu order by weekday, array_position(array['breakfast','lunch','snacks','dinner'], meal)`)).rows;
}
export const menuSchema = z.object({ weekday: z.number().int().min(1).max(7), meal: z.enum(['breakfast', 'lunch', 'snacks', 'dinner']), items: z.string().trim().min(2).max(300) });
export async function setMenu(tx: Tx, collegeId: string, raw: unknown): Promise<void> {
  const m = menuSchema.parse(raw);
  await tx.query(`insert into hostel.mess_menu(college_id, weekday, meal, items) values ($1,$2,$3,$4) on conflict (college_id, weekday, meal) do update set items = excluded.items`, [collegeId, m.weekday, m.meal, m.items]);
}

export const complaintSchema = z.object({ category: z.enum(['mess', 'room', 'maintenance', 'other']), body: z.string().trim().min(3).max(500), admissionNo: z.string().trim().max(30).optional() });
export async function addComplaint(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const c = complaintSchema.parse(raw);
  const student = c.admissionNo ? await studentByAdmission(tx, c.admissionNo) : null;
  return (await tx.query<{ id: string }>(`insert into hostel.complaints(college_id, student_id, category, body) values ($1,$2,$3,$4) returning id`, [collegeId, student?.id ?? null, c.category, c.body])).rows[0]!.id;
}
export async function resolveComplaint(tx: Tx, id: string): Promise<void> {
  const r = await tx.query(`update hostel.complaints set status = 'resolved', resolved_at = now() where id = $1 and status = 'open' returning id`, [id]);
  if (!r.rows[0]) throw new AcademicsError('Open complaint not found', 'not_found');
}

// ---------------------------------------------------------------- setting up blocks and rooms
const blockSchema = z.object({ name: z.string().trim().min(1).max(60), kind: z.enum(['boys', 'girls', 'mixed']) });
const MAX_ROOMS_AT_ONCE = 200;

async function residentsOf(tx: Tx, blockName: string, roomNo?: string): Promise<number> {
  return (await tx.query<{ n: number }>(
    `select count(*)::int as n from campus.student_services where hostel_block = $1 and residence = 'hostel' ${roomNo === undefined ? '' : 'and room_no = $2'}`, roomNo === undefined ? [blockName] : [blockName, roomNo])).rows[0]!.n;
}
async function blockById(tx: Tx, id: string): Promise<{ id: string; name: string; kind: string }> {
  return (await tx.query<{ id: string; name: string; kind: string }>('select id, name, kind from hostel.blocks where id = $1', [id])).rows[0] ?? notFound('Block');
}
async function nameTaken(tx: Tx, name: string, exceptId?: string): Promise<boolean> {
  return (await tx.query('select 1 from hostel.blocks where lower(name) = lower($1) and id <> coalesce($2::uuid, \'00000000-0000-0000-0000-000000000000\')', [name, exceptId ?? null])).rows.length > 0;
}

export async function addBlock(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const b = blockSchema.parse(raw);
  if (await nameTaken(tx, b.name)) throw new AcademicsError(`There is already a block called ${b.name}`, 'conflict');
  return (await tx.query<{ id: string }>('insert into hostel.blocks(college_id, name, kind) values ($1,$2,$3) returning id', [collegeId, b.name, b.kind])).rows[0]!.id;
}

/** Renames a block (its residents follow it) or changes who it is for, which must still suit the people living in it. */
export async function editBlock(tx: Tx, id: string, raw: unknown): Promise<void> {
  const b = blockSchema.partial().parse(raw);
  const cur = await blockById(tx, id);
  const name = b.name ?? cur.name; const kind = b.kind ?? cur.kind;
  if (name.toLowerCase() !== cur.name.toLowerCase() && (await nameTaken(tx, name, id))) throw new AcademicsError(`There is already a block called ${name}`, 'conflict');
  if (kind !== cur.kind && kind !== 'mixed') {
    const wrong = (await tx.query<{ n: number }>(
      `select count(*)::int as n from campus.student_services ss join sis.students s on s.id = ss.student_id
        where ss.hostel_block = $1 and ss.residence = 'hostel' and s.gender = $2`, [cur.name, kind === 'boys' ? 'female' : 'male'])).rows[0]!.n;
    if (wrong > 0) throw new AcademicsError(`${wrong} ${wrong === 1 ? 'resident is' : 'residents are'} ${kind === 'boys' ? 'girls' : 'boys'}, so this cannot become a ${kind === 'boys' ? "boys'" : "girls'"} block`, 'conflict');
  }
  await tx.query('update hostel.blocks set name = $2, kind = $3 where id = $1', [id, name, kind]);
  if (name !== cur.name) await tx.query('update campus.student_services set hostel_block = $2 where hostel_block = $1', [cur.name, name]);
}

export async function deleteBlock(tx: Tx, id: string): Promise<void> {
  const cur = await blockById(tx, id);
  const n = await residentsOf(tx, cur.name);
  if (n > 0) throw new AcademicsError(`${n} ${n === 1 ? 'resident lives' : 'residents live'} in ${cur.name}. Move them out first`, 'conflict');
  await tx.query('delete from hostel.rooms where block_id = $1', [id]);
  await tx.query('delete from hostel.blocks where id = $1', [id]);
}

/** "101-110, 201, 202" becomes those room numbers: a range, a list, or both. */
function expandRooms(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(',').map((t) => t.trim()).filter(Boolean)) {
    const range = raw.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const [from, to] = [Number(range[1]), Number(range[2])];
      if (to < from) throw new AcademicsError(`${raw} runs backwards`, 'invalid');
      if (to - from + 1 > MAX_ROOMS_AT_ONCE) throw new AcademicsError(`Too many rooms at once: at most ${MAX_ROOMS_AT_ONCE}`, 'invalid');
      for (let n = from; n <= to; n++) out.push(String(n));
    } else if (raw.length <= 20) out.push(raw);
    else throw new AcademicsError(`${raw} is too long for a room number`, 'invalid');
    if (out.length > MAX_ROOMS_AT_ONCE) throw new AcademicsError(`Too many rooms at once: at most ${MAX_ROOMS_AT_ONCE}`, 'invalid');
  }
  if (out.length === 0) throw new AcademicsError('Enter at least one room number', 'invalid');
  return [...new Set(out)];
}

export async function addRooms(tx: Tx, collegeId: string, blockId: string, raw: unknown): Promise<{ added: number; skipped: number }> {
  const b = z.object({ rooms: z.string().trim().min(1).max(2000), capacity: z.number().int().min(1).max(12) }).parse(raw);
  await blockById(tx, blockId);
  const wanted = expandRooms(b.rooms);
  const r = await tx.query(`insert into hostel.rooms(college_id, block_id, room_no, capacity) select $1, $2, n, $3 from unnest($4::text[]) n on conflict (block_id, room_no) do nothing returning id`, [collegeId, blockId, b.capacity, wanted]);
  return { added: r.rows.length, skipped: wanted.length - r.rows.length };
}

export async function setRoomCapacity(tx: Tx, blockId: string, roomNo: string, raw: unknown): Promise<void> {
  const b = z.object({ capacity: z.number().int().min(1).max(12) }).parse(raw);
  const block = await blockById(tx, blockId);
  const n = await residentsOf(tx, block.name, roomNo);
  if (b.capacity < n) throw new AcademicsError(`${n} ${n === 1 ? 'resident lives' : 'residents live'} in room ${roomNo}, so it needs at least ${n} beds`, 'conflict');
  if (!(await tx.query('update hostel.rooms set capacity = $3 where block_id = $1 and room_no = $2 returning id', [blockId, roomNo, b.capacity])).rows[0]) notFound('Room');
}

export async function deleteRoom(tx: Tx, blockId: string, roomNo: string): Promise<void> {
  const block = await blockById(tx, blockId);
  const n = await residentsOf(tx, block.name, roomNo);
  if (n > 0) throw new AcademicsError(`${n} ${n === 1 ? 'resident lives' : 'residents live'} in room ${roomNo}. Move them out first`, 'conflict');
  if (!(await tx.query('delete from hostel.rooms where block_id = $1 and room_no = $2 returning id', [blockId, roomNo])).rows[0]) notFound('Room');
}
