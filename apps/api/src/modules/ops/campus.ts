import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { notFound } from './common';
import { syncStudentFees } from './feeplans';

// Where a student stays (hostel room or home) and how they travel (college bus, own vehicle, none). One row per student in campus.student_services;
// every screen (student profile, route riders, hostel blocks, fees dues) reads that row, so a change here shows everywhere.

export interface CampusOptions {
  blocks: { id: string; name: string; kind: string; rooms: { room_no: string; capacity: number; occupied: number }[] }[];
  routes: { id: string; name: string; capacity: number; riders: number; stops: string[] }[];
}

/** Blocks with their rooms and free beds, and routes with their stops: what the assignment forms choose from. */
export async function campusOptions(tx: Tx): Promise<CampusOptions> {
  const blocks = (await tx.query<{ id: string; name: string; kind: string }>('select id, name, kind from hostel.blocks order by name')).rows;
  const rooms = (await tx.query<{ block_id: string; room_no: string; capacity: number; occupied: number }>(
    `select r.block_id, r.room_no, r.capacity, (select count(*)::int from campus.student_services ss join hostel.blocks b on b.name = ss.hostel_block
        where b.id = r.block_id and ss.room_no = r.room_no and ss.residence = 'hostel') as occupied
       from hostel.rooms r order by length(r.room_no), r.room_no`)).rows;
  const routes = (await tx.query<{ id: string; name: string; capacity: number; riders: number }>(
    `select r.id, r.name, r.capacity, (select count(*)::int from campus.student_services ss where ss.bus_route = r.name and ss.transport = 'college_bus') as riders from transport.routes r order by r.name`)).rows;
  const stops = (await tx.query<{ route_id: string; name: string }>('select route_id, name from transport.stops order by route_id, seq')).rows;
  return {
    blocks: blocks.map((b) => ({ ...b, rooms: rooms.filter((r) => r.block_id === b.id).map(({ block_id: _b, ...r }) => r) })),
    routes: routes.map((r) => ({ ...r, stops: stops.filter((s) => s.route_id === r.id).map((s) => s.name) })),
  };
}

export interface CampusStudent {
  id: string; full_name: string; admission_no: string; roll_no: string | null; program_name: string;
  residence: string | null; hostel_block: string | null; room_no: string | null; transport: string | null; bus_route: string | null; bus_stop: string | null;
}

/** Student search for the pickers: by name, admission number or roll number, with where they are now. */
export async function campusStudents(tx: Tx, q: string): Promise<CampusStudent[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  const like = `%${term.replace(/[%_\\]/g, '\\$&')}%`;
  return (await tx.query<CampusStudent>(
    `select s.id, s.full_name, s.admission_no, s.roll_no, p.name as program_name, ss.residence, ss.hostel_block, ss.room_no, ss.transport, ss.bus_route, ss.bus_stop
       from sis.students s join acad.programs p on p.id = s.program_id left join campus.student_services ss on ss.student_id = s.id
      where s.status = 'active' and (s.full_name ilike $1 or s.admission_no ilike $1 or s.roll_no ilike $1)
      order by (s.admission_no ilike $2 || '%') desc, s.full_name limit 8`, [like, term])).rows;
}

const name = z.string().trim().min(1).max(60);
const staySchema = z.object({ residence: z.enum(['hostel', 'day_scholar']), hostelBlock: name.optional(), roomNo: z.string().trim().min(1).max(20).optional() })
  .refine((s) => s.residence !== 'hostel' || (s.hostelBlock && s.roomNo), { message: 'Choose the hostel block and the room' });
const travelSchema = z.object({ transport: z.enum(['college_bus', 'own_vehicle', 'none']), busRoute: name.optional(), busStop: name.optional(), expectRoute: name.optional() })
  .refine((t) => t.transport !== 'college_bus' || (t.busRoute && t.busStop), { message: 'Choose the bus route and the stop' });

async function history(tx: Tx, collegeId: string, studentId: string, actorId: string, kind: 'stay' | 'travel', note: string): Promise<void> {
  await tx.query(`insert into sis.student_events(college_id, student_id, kind, actor_id, note) values ($1,$2,$3,$4,$5)`, [collegeId, studentId, kind, actorId, note]);
}

/** Puts a student in a hostel room, or records that they are a day scholar. Checks the room exists, has a free bed, and suits the student's gender. */
export async function setStay(tx: Tx, collegeId: string, actorId: string, studentId: string, raw: unknown): Promise<{ residence: string; hostelBlock: string | null; roomNo: string | null; feesAdded: number; feesWaived: number }> {
  const s = staySchema.parse(raw);
  const st = (await tx.query<{ gender: string | null }>('select gender from sis.students where id = $1', [studentId])).rows[0] ?? notFound('Student');
  let block: string | null = null; let room: string | null = null;
  if (s.residence === 'hostel') {
    const b = (await tx.query<{ id: string; kind: string }>('select id, kind from hostel.blocks where name = $1', [s.hostelBlock])).rows[0];
    if (!b) throw new AcademicsError(`There is no hostel block called ${s.hostelBlock}`, 'invalid');
    const r = (await tx.query<{ capacity: number }>('select capacity from hostel.rooms where block_id = $1 and room_no = $2 for update', [b.id, s.roomNo])).rows[0];
    if (!r) throw new AcademicsError(`Room ${s.roomNo} is not in ${s.hostelBlock}`, 'invalid');
    if ((b.kind === 'boys' && st.gender === 'female') || (b.kind === 'girls' && st.gender === 'male')) throw new AcademicsError(`${s.hostelBlock} is a ${b.kind === 'boys' ? "boys'" : "girls'"} hostel`, 'invalid');
    const taken = (await tx.query<{ n: number }>(
      `select count(*)::int as n from campus.student_services where hostel_block = $1 and room_no = $2 and residence = 'hostel' and student_id <> $3`, [s.hostelBlock, s.roomNo, studentId])).rows[0]!.n;
    if (taken >= r.capacity) throw new AcademicsError(`Room ${s.roomNo} is full (${taken} of ${r.capacity} beds taken)`, 'conflict');
    block = s.hostelBlock!; room = s.roomNo!;
  }
  await tx.query(
    `insert into campus.student_services(college_id, student_id, residence, hostel_block, room_no, transport) values ($1,$2,$3,$4,$5,'none')
     on conflict (student_id) do update set residence = excluded.residence, hostel_block = excluded.hostel_block, room_no = excluded.room_no`,
    [collegeId, studentId, s.residence, block, room]);
  await history(tx, collegeId, studentId, actorId, 'stay', block ? `Hostel: ${block}, room ${room}` : 'Day scholar');
  const fees = await syncStudentFees(tx, collegeId, actorId, studentId, { only: 'hostel' });
  return { residence: s.residence, hostelBlock: block, roomNo: room, feesAdded: fees.added, feesWaived: fees.waived };
}

/** Puts a student on a bus route and stop, or records own vehicle or no transport. A full bus still takes the rider, and says so. */
export async function setTravel(tx: Tx, collegeId: string, actorId: string, studentId: string, raw: unknown): Promise<{ transport: string; busRoute: string | null; busStop: string | null; riders: number; capacity: number | null; overCapacity: boolean; feesAdded: number; feesWaived: number }> {
  const t = travelSchema.parse(raw);
  if (!(await tx.query('select 1 from sis.students where id = $1', [studentId])).rows[0]) notFound('Student');
  // a screen that is about to remove someone from a bus says which bus it thinks they are on
  if (t.expectRoute && (await tx.query('select 1 from campus.student_services where student_id = $1 and bus_route = $2 and transport = \'college_bus\'', [studentId, t.expectRoute])).rows.length === 0) throw new AcademicsError(`That student is no longer on ${t.expectRoute}. Reload the page`, 'conflict');
  let route: string | null = null; let stop: string | null = null; let capacity: number | null = null;
  if (t.transport === 'college_bus') {
    const r = (await tx.query<{ id: string; capacity: number }>('select id, capacity from transport.routes where name = $1', [t.busRoute])).rows[0];
    if (!r) throw new AcademicsError(`There is no bus route called ${t.busRoute}`, 'invalid');
    if (!(await tx.query('select 1 from transport.stops where route_id = $1 and name = $2', [r.id, t.busStop])).rows[0]) throw new AcademicsError(`${t.busStop} is not a stop on ${t.busRoute}`, 'invalid');
    route = t.busRoute!; stop = t.busStop!; capacity = r.capacity;
  }
  // a student with no record yet is taken to be a day scholar until their stay is recorded
  await tx.query(
    `insert into campus.student_services(college_id, student_id, residence, transport, bus_route, bus_stop) values ($1,$2,'day_scholar',$3,$4,$5)
     on conflict (student_id) do update set transport = excluded.transport, bus_route = excluded.bus_route, bus_stop = excluded.bus_stop`,
    [collegeId, studentId, t.transport, route, stop]);
  const riders = route ? (await tx.query<{ n: number }>(`select count(*)::int as n from campus.student_services where bus_route = $1 and transport = 'college_bus'`, [route])).rows[0]!.n : 0;
  await history(tx, collegeId, studentId, actorId, 'travel', route ? `Bus: ${route}, stop ${stop}` : t.transport === 'own_vehicle' ? 'Own vehicle' : 'No transport');
  const fees = await syncStudentFees(tx, collegeId, actorId, studentId, { only: 'bus' });
  return { transport: t.transport, busRoute: route, busStop: stop, riders, capacity, overCapacity: capacity !== null && riders > capacity, feesAdded: fees.added, feesWaived: fees.waived };
}
