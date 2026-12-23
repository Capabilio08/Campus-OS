'use client';

import { useState } from 'react';

export interface CampusOptions {
  blocks: { id: string; name: string; kind: string; rooms: { room_no: string; capacity: number; occupied: number }[] }[];
  routes: { id: string; name: string; capacity: number; riders: number; stops: string[] }[];
}
export interface CampusNow { residence: string | null; hostel_block: string | null; room_no: string | null; transport: string | null; bus_route: string | null; bus_stop: string | null }
type Action = (f: FormData) => Promise<void>;

/** Where the student stays and how they travel: two small forms whose choices depend on each other (block → room, route → stop). */
export function StayTravelForms({ college, studentId, now, options, canStay, canTravel, saveStay, saveTravel }: {
  college: string; studentId: string; now: CampusNow; options: CampusOptions; canStay: boolean; canTravel: boolean; saveStay: Action; saveTravel: Action;
}) {
  const [residence, setResidence] = useState(now.residence ?? 'day_scholar');
  const [block, setBlock] = useState(now.hostel_block ?? '');
  const [transport, setTransport] = useState(now.transport ?? 'none');
  const [route, setRoute] = useState(now.bus_route ?? '');
  const rooms = options.blocks.find((b) => b.name === block)?.rooms ?? [];
  const stops = options.routes.find((r) => r.name === route)?.stops ?? [];
  const hidden = <><input type="hidden" name="college" value={college} /><input type="hidden" name="studentId" value={studentId} /></>;
  return (
    <div className="stay-grid">
      {canStay && (
        <form action={saveStay} className="stay-card stay-edit">{hidden}
          <h3>Change where they stay</h3>
          <label>Stays<select name="residence" value={residence} onChange={(e) => setResidence(e.target.value)}><option value="day_scholar">Day scholar (home)</option><option value="hostel">Hostel resident</option></select></label>
          {residence === 'hostel' && (<>
            <label>Block<select name="hostelBlock" value={block} onChange={(e) => setBlock(e.target.value)} required><option value="">Choose</option>{options.blocks.map((b) => <option key={b.id} value={b.name}>{b.name} ({b.kind})</option>)}</select></label>
            <label>Room<select name="roomNo" defaultValue={now.room_no ?? ''} key={block} required><option value="">Choose</option>
              {rooms.map((r) => { const mine = block === now.hostel_block && r.room_no === now.room_no; const free = r.capacity - r.occupied + (mine ? 1 : 0); return <option key={r.room_no} value={r.room_no} disabled={free <= 0}>{r.room_no} · {free > 0 ? `${free} free` : 'full'}</option>; })}</select></label>
          </>)}
          <button className="btn small" type="submit">Save stay</button>
        </form>
      )}
      {canTravel && (
        <form action={saveTravel} className="stay-card stay-edit">{hidden}
          <h3>Change how they travel</h3>
          <label>Travels by<select name="transport" value={transport} onChange={(e) => setTransport(e.target.value)}><option value="none">No transport</option><option value="college_bus">College bus</option><option value="own_vehicle">Own vehicle</option></select></label>
          {transport === 'college_bus' && (<>
            <label>Route<select name="busRoute" value={route} onChange={(e) => setRoute(e.target.value)} required><option value="">Choose</option>{options.routes.map((r) => <option key={r.id} value={r.name}>{r.name} · {r.riders}/{r.capacity} seats</option>)}</select></label>
            <label>Stop<select name="busStop" defaultValue={now.bus_stop ?? ''} key={route} required><option value="">Choose</option>{stops.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
          </>)}
          <button className="btn small" type="submit">Save travel</button>
        </form>
      )}
    </div>
  );
}
