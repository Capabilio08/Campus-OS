import Link from "next/link";
import { BedDouble, Utensils } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Banner } from "./AcademicsScreens";
import { HostelBoards } from "./HostelViews";
import "./academics.css";
import "./attendance.css";
import "./research.css";
import "./campus-places.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const go = (v: string) => `/org/campus/hostel?v=${v}`;
const money = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(1)} L` : `₹${Math.round(v).toLocaleString("en-IN")}`);
const COPY: Record<string, [string, string]> = {
  blocks: ["Blocks and rooms", "Each hostel block, how many beds it has and how many are taken."], residents: ["Residents", "Who lives where, by block and room."], requests: ["Allotment requests", "Students asking for a hostel seat, from request to room."],
  fees: ["Fee dues and alerts", "Hostel and mess fees still to collect, and who has been reminded."], menu: ["Mess menu and timings", "What is served each day, and when the mess opens."], complaints: ["Complaints", "Problems raised by residents, until they are fixed."],
};

export async function HostelView({ collegeId, view, blockFilter, canEdit }: { collegeId: string; view: string; blockFilter?: string; canEdit: boolean }) {
  if (view === "overview") return <Overview collegeId={collegeId} />;
  const [k] = await q<{ beds: number; occ: number; open: number; reqs: number; dues: number }>(
    `select (select coalesce(sum(capacity),0)::int from hostel.rooms where college_id=$1) beds, (select count(*)::int from campus.student_services where college_id=$1 and residence='hostel') occ,
            (select count(*)::int from hostel.complaints where college_id=$1 and status<>'resolved') open, (select count(*)::int from campus_ops.hostel_requests where college_id=$1 and status in ('pending','requested','new')) reqs,
            (select coalesce(sum(amount_due - amount_paid),0)::int from fin.fee_ledger where college_id=$1 and fee_type in ('hostel','mess') and status in ('due','partial')) dues`, [collegeId]);
  const stats = ({ blocks: [{ n: k.beds, l: "beds" }, { n: k.occ, l: "residents" }], residents: [{ n: k.occ, l: "residents" }], requests: [{ n: k.reqs, l: "waiting" }], fees: [{ n: money(k.dues), l: "still due" }], complaints: [{ n: k.open, l: "open" }], menu: [] } as Record<string, { n: string | number; l: string }[]>)[view] ?? [];
  const [title, hint] = COPY[view] ?? COPY.blocks;
  return <div className="flex flex-col gap-5"><Banner title={title} hint={hint} stats={stats} /><HostelBoards collegeId={collegeId} view={view} blockFilter={blockFilter} canEdit={canEdit} /></div>;
}

async function Overview({ collegeId }: { collegeId: string }) {
  const [blocks, rooms, cats, [m], [due], reqs] = await Promise.all([
    q<{ id: string; name: string; kind: string; rooms: number; beds: number; occ: number }>("select b.id, b.name, b.kind, count(r.id)::int rooms, coalesce(sum(r.capacity),0)::int beds, (select count(*)::int from campus.student_services v where v.college_id=$1 and v.residence='hostel' and v.hostel_block=b.name) occ from hostel.blocks b left join hostel.rooms r on r.block_id=b.id where b.college_id=$1 group by b.id order by b.name", [collegeId]),
    q<{ block: string; no: string; cap: number; occ: number }>("select b.name block, r.room_no no, r.capacity cap, (select count(*)::int from campus.student_services v where v.college_id=$1 and v.residence='hostel' and v.hostel_block=b.name and v.room_no=r.room_no) occ from hostel.blocks b join hostel.rooms r on r.block_id=b.id where b.college_id=$1 order by b.name, r.room_no", [collegeId]),
    q<{ category: string; n: number }>("select category, count(*)::int n from hostel.complaints where college_id=$1 and status<>'resolved' group by 1 order by 2 desc", [collegeId]),
    q<{ breakfast: string | null; lunch: string | null; snacks: string | null; dinner: string | null }>("select max(items) filter (where meal='breakfast') breakfast, max(items) filter (where meal='lunch') lunch, max(items) filter (where meal='snacks') snacks, max(items) filter (where meal='dinner') dinner from hostel.mess_menu where college_id=$1 and weekday = extract(isodow from (now() at time zone 'Asia/Kolkata')::date)::int", [collegeId]),
    q<{ due: number; students: number }>("select coalesce(sum(amount_due - amount_paid),0)::float8 due, count(distinct student_id)::int students from fin.fee_ledger where college_id=$1 and fee_type in ('hostel','mess') and status in ('due','partial')", [collegeId]),
    q<{ n: number }>("select count(*)::int n from campus_ops.hostel_requests where college_id=$1 and status in ('pending','requested','new')", [collegeId]),
  ]);
  const beds = blocks.reduce((a, b) => a + b.beds, 0), occ = blocks.reduce((a, b) => a + b.occ, 0), pct = beds ? Math.round((100 * occ) / beds) : 0, open = cats.reduce((a, c) => a + c.n, 0);
  const state = (r: { cap: number; occ: number }) => (r.occ > r.cap ? "over" : r.occ === 0 ? "empty" : r.occ >= r.cap ? "full" : "part");
  const byBlock = [...Map.groupBy(rooms, (r) => r.block)];
  const free = rooms.reduce((a, r) => a + Math.max(0, r.cap - r.occ), 0);
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <div className="at-ring" data-tone={pct >= 95 ? "bad" : pct >= 60 ? "mid" : "good"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${pct * 3.6}deg, #eee9df 0)` }}><div><b>{beds ? `${pct}%` : "—"}</b><small>beds taken</small></div></div>
        <div className="at-hbody"><small>Hostel</small><h2>{beds ? `${occ.toLocaleString("en-IN")} residents in ${blocks.length} blocks, ${free} beds free` : "Add the hostel blocks and rooms"}</h2><p>{open} open complaint{open === 1 ? "" : "s"}, {reqs[0].n} allotment request{reqs[0].n === 1 ? "" : "s"} waiting, and {due.students} resident{due.students === 1 ? "" : "s"} with hostel or mess fees due.</p>
          <div className="at-hk"><Link href={go("blocks")}><b>{beds}</b><small>beds</small></Link><Link href={go("residents")}><b>{occ}</b><small>residents</small></Link><Link href={go("complaints")} data-tone={open ? "mid" : undefined}><b>{open}</b><small>open complaints</small></Link><Link href={go("fees")} data-tone={due.due ? "bad" : undefined}><b>{money(due.due)}</b><small>fees due</small></Link></div></div>
      </section>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Block by block</h2><Link href={go("blocks")}>Manage blocks</Link></div>
          {blocks.map((b) => { const p = b.beds ? Math.round((100 * b.occ) / b.beds) : 0; return <div key={b.id} className="at-dept wide"><span>Block {b.name} <small style={{ display: "inline", textTransform: "capitalize" }}>· {b.kind}</small><small>{b.occ} of {b.beds} beds · {b.rooms} rooms</small></span><div className="at-track"><i data-tone={p >= 95 ? "bad" : p >= 75 ? "mid" : "good"} style={{ width: `${p}%` }} /></div><b>{p}%</b></div>; })}</section>
        <div className="flex flex-col gap-4">
          <section className="at-panel"><div className="at-head"><h2>Today on the mess menu</h2><Link href={go("menu")}>Full menu</Link></div>
            {!m || (!m.breakfast && !m.lunch && !m.snacks && !m.dinner) ? <p className="at-note"><Utensils size={15} aria-hidden style={{ display: "inline" }} /> No menu is set for today.</p> : <dl className="hs-menu">{([["Breakfast", m.breakfast], ["Lunch", m.lunch], ["Snacks", m.snacks], ["Dinner", m.dinner]] as const).map(([l, v]) => v && <div key={l}><dt>{l}</dt><dd>{v}</dd></div>)}</dl>}</section>
          <section className="at-panel"><div className="at-head"><h2>Open complaints</h2><Link href={go("complaints")}>All</Link></div>
            {cats.length === 0 ? <p className="at-note">No open complaints.</p> : cats.map((c) => <div key={c.category} className="at-dept wide"><span style={{ textTransform: "capitalize" }}>{c.category}</span><div className="at-track"><i data-tone="mid" style={{ width: `${(100 * c.n) / Math.max(1, cats[0].n)}%` }} /></div><b>{c.n}</b></div>)}</section>
        </div>
      </div>
      <section className="at-panel"><div className="at-head"><h2>Room map</h2><small><BedDouble size={13} aria-hidden style={{ display: "inline" }} /> one square for every room. Hover for the room number.</small></div>
        <p className="hs-key"><span><i style={{ background: "#ece8dd" }} />Empty</span><span><i style={{ background: "#7fd1a0" }} />Some beds free</span><span><i style={{ background: "#4361ee" }} />Full</span><span><i style={{ background: "#d92d3a" }} />Over capacity</span></p>
        <div className="hs-map" style={{ marginTop: 14 }}>{byBlock.map(([name, list]) => <div key={name} className="hs-block"><h3>Block {name}<small>{list.filter((r) => r.occ > 0).length} of {list.length} rooms in use</small></h3><div className="hs-rooms">{list.map((r) => <i key={r.no} data-s={state(r)} title={`Room ${r.no}: ${r.occ} of ${r.cap} beds`} />)}</div></div>)}</div></section>
    </div>
  );
}
