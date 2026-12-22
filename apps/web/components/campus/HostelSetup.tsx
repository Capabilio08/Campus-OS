"use client";

import { useActionState, useState, useTransition } from "react";
import { Building2, Plus } from "lucide-react";
import { addBlockAction, addRoomsAction, removeBlockAction } from "@/app/org/campus/hostel/manage-actions";
import type { FormState } from "@/lib/campus/auth";
import "./hostel-setup.css";

interface Block { id: string; name: string; kind: string; rooms: number }
const msg = (s: FormState) => (s.error ? <p role="alert" className="hx-bad">{s.error}</p> : s.ok ? <p role="status" className="hx-ok">{s.ok}</p> : null);

function AddBlock() {
  const [state, action, pending] = useActionState<FormState, FormData>(addBlockAction, {});
  return (
    <form action={action} className="hx-card"><h3>1. Add a block</h3><p>A block is a hostel building, such as A for boys or D for girls.</p>
      <div className="hx-row"><label>Block name<input name="name" required maxLength={60} placeholder="A" /></label><label>For<select name="kind" defaultValue="boys"><option value="boys">Boys</option><option value="girls">Girls</option><option value="mixed">Mixed</option></select></label></div>
      <button type="submit" className="o-btn" disabled={pending}><Plus size={14} aria-hidden /> {pending ? "Adding…" : "Add block"}</button>{msg(state)}</form>
  );
}

function AddRooms({ blocks }: { blocks: Block[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addRoomsAction, {});
  const [mode, setMode] = useState<"floors" | "one">("floors"), [floors, setFloors] = useState("3"), [per, setPer] = useState("10"), [cap, setCap] = useState("3");
  const total = (Number(floors) || 0) * (Number(per) || 0);
  return (
    <form action={action} className="hx-card"><h3>2. Add rooms to a block</h3><p>Build a whole building at once, or add a single room.</p>
      <input type="hidden" name="mode" value={mode} />
      <div className="hx-tabs" role="tablist"><button type="button" role="tab" aria-selected={mode === "floors"} onClick={() => setMode("floors")}>Whole building</button><button type="button" role="tab" aria-selected={mode === "one"} onClick={() => setMode("one")}>One room</button></div>
      <div className="hx-row"><label>Block<select name="blockId" required defaultValue=""><option value="" disabled>Choose a block</option>{blocks.map((b) => <option key={b.id} value={b.id}>Block {b.name}</option>)}</select></label><label>Beds in each room<input name="capacity" type="number" min={1} max={12} value={cap} onChange={(e) => setCap(e.target.value)} required /></label></div>
      {mode === "floors" ? (
        <><div className="hx-row"><label>Floors<input name="floors" type="number" min={1} max={12} value={floors} onChange={(e) => setFloors(e.target.value)} required /></label><label>Rooms on each floor<input name="perFloor" type="number" min={1} max={99} value={per} onChange={(e) => setPer(e.target.value)} required /></label></div>
          <label className="hx-check"><input type="checkbox" name="ground" /> Start from the ground floor (rooms 001, 002 …)</label>
          <p className="hx-preview">{total > 0 ? <>This adds <b>{total} rooms</b> and <b>{total * (Number(cap) || 0)} beds</b>, numbered 101, 102 … up to {floors}{String(Number(per) || 0).padStart(2, "0")}. Rooms that already exist are left alone.</> : "Enter the floors and rooms per floor."}</p></>
      ) : <div className="hx-row"><label>Room number<input name="roomNo" maxLength={20} placeholder="204" required /></label></div>}
      <button type="submit" className="o-btn" disabled={pending || blocks.length === 0}><Building2 size={14} aria-hidden /> {pending ? "Adding…" : mode === "floors" ? "Add the rooms" : "Add the room"}</button>{blocks.length === 0 && <p className="hx-hint">Add a block first.</p>}{msg(state)}</form>
  );
}

/** Where hostel blocks and rooms are created: first a block, then its rooms. */
export function HostelSetup({ blocks, open }: { blocks: Block[]; open: boolean }) {
  const [show, setShow] = useState(open);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <section className="hx-wrap">
      <header><div><h2>Set up blocks and rooms</h2><p>{blocks.length === 0 ? "Start here: add a block, then its rooms." : "Add another block, or more rooms to an existing one."}</p></div><button type="button" className={show ? "o-btn o-btn-ghost" : "o-btn"} onClick={() => setShow((s) => !s)} aria-expanded={show}>{show ? "Close" : "Add blocks or rooms"}</button></header>
      {show && (
        <>
          <div className="hx-grid"><AddBlock /><AddRooms blocks={blocks} /></div>
          {blocks.length > 0 && <ul className="hx-blocks">{blocks.map((b) => <li key={b.id}><b>Block {b.name}</b><span>{b.kind} · {b.rooms} room{b.rooms === 1 ? "" : "s"}</span>{b.rooms === 0 && <button type="button" disabled={pending} onClick={() => start(async () => { const r = await removeBlockAction(b.id); setErr(r.error ?? null); })}>Remove</button>}</li>)}</ul>}
          {err && <p role="alert" className="hx-bad">{err}</p>}
        </>)}
    </section>
  );
}
