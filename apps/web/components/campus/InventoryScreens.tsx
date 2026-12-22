import Link from "next/link";
import { Boxes, ClipboardList, PackageCheck, ShieldCheck, Wrench } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Banner } from "./AcademicsScreens";
import { InventoryBoards } from "./InventoryViews";
import "./academics.css";
import "./attendance.css";
import "./results.css";
import "./research.css";
import "./inventory.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const go = (v: string) => `/org/campus/inventory?v=${v}`;
const inr = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(1)} L` : `₹${Math.round(v).toLocaleString("en-IN")}`);
const day = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const COPY: Record<string, [string, string]> = {
  requests: ["Purchase requests", "Every request on its way from asking to receiving, with the bill or quotation as proof."], vendors: ["Vendors and quotations", "Who the college buys from, and the quotes waiting for a decision."],
  stores: ["Stores and stock", "What is on the shelf, what is running low, and a one-tap way to update the count."], assets: ["Assets", "Everything the college owns, tagged with a QR code and backed by photos and invoices."], maintenance: ["Maintenance", "Faults reported on assets, from reported to fixed, with before and after photos."],
};

export async function InventoryView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  if (view === "overview") return <Overview collegeId={collegeId} />;
  const [k] = await q<{ pr: number; open: number; quotes: number; low: number; items: number; assets: number; value: number; tickets: number }>(
    `select (select count(*)::int from campus_ops.purchase_requests where college_id=$1 and status in ('requested','approved','ordered')) pr, (select count(*)::int from campus_ops.purchase_requests where college_id=$1 and status='requested') open,
            (select count(*)::int from campus_ops.vendor_quotations where college_id=$1 and status='pending') quotes, (select count(*)::int from campus_ops.store_items where college_id=$1 and qty_in_stock <= reorder_level) low, (select count(*)::int from campus_ops.store_items where college_id=$1) items,
            (select count(*)::int from campus_ops.assets where college_id=$1) assets, (select coalesce(sum(purchase_cost),0)::float8 from campus_ops.assets where college_id=$1) value, (select count(*)::int from campus_ops.asset_maintenance where college_id=$1 and status<>'resolved') tickets`, [collegeId]);
  const stats = ({ requests: [{ n: k.pr, l: "in progress" }, { n: k.open, l: "waiting for approval" }], vendors: [{ n: k.quotes, l: "quotes to decide" }], stores: [{ n: k.items, l: "items" }, { n: k.low, l: "low on stock" }], assets: [{ n: k.assets, l: "assets" }, { n: inr(k.value), l: "book value" }], maintenance: [{ n: k.tickets, l: "open faults" }] } as Record<string, { n: string | number; l: string }[]>)[view] ?? [];
  const [title, hint] = COPY[view] ?? COPY.requests;
  return <div className="flex flex-col gap-5"><Banner title={title} hint={hint} stats={stats} /><InventoryBoards collegeId={collegeId} view={view} canEdit={canEdit} /></div>;
}

async function Overview({ collegeId }: { collegeId: string }) {
  const [[a], byCat, warranty, low, faults, pipe, quotes] = await Promise.all([
    q<{ n: number; value: number; in_use: number; faulty: number; proofs: number }>(`select count(*)::int n, coalesce(sum(purchase_cost),0)::float8 value, count(*) filter (where status='in_use')::int in_use, count(*) filter (where status <> 'in_use')::int faulty, (select count(distinct entity_id)::int from campus_ops.inventory_proofs where college_id=$1 and entity_type='asset') proofs from campus_ops.assets where college_id=$1`, [collegeId]),
    q<{ category: string; n: number; value: number }>("select category, count(*)::int n, coalesce(sum(purchase_cost),0)::float8 value from campus_ops.assets where college_id=$1 group by 1 order by 3 desc limit 6", [collegeId]),
    q<{ id: string; tag: string; name: string; until: Date; days: number }>("select id, asset_tag tag, name, warranty_until until, (warranty_until - current_date)::int days from campus_ops.assets where college_id=$1 and warranty_until between current_date and current_date + 90 order by warranty_until limit 5", [collegeId]),
    q<{ id: string; name: string; qty: number; level: number; unit: string }>("select id, name, qty_in_stock qty, reorder_level level, unit from campus_ops.store_items where college_id=$1 and qty_in_stock <= reorder_level order by qty_in_stock::float / greatest(reorder_level,1) limit 6", [collegeId]),
    q<{ id: string; tag: string; name: string; issue: string; on: Date; cost: number }>("select m.id, a.asset_tag tag, a.name, m.issue, m.reported_on \"on\", m.cost::float8 cost from campus_ops.asset_maintenance m join campus_ops.assets a on a.id=m.asset_id where m.college_id=$1 and m.status<>'resolved' order by m.reported_on limit 5", [collegeId]),
    q<{ status: string; n: number; total: number }>("select status, count(*)::int n, coalesce(sum(estimated_cost),0)::float8 total from campus_ops.purchase_requests where college_id=$1 group by 1", [collegeId]),
    q<{ n: number; total: number }>("select count(*)::int n, coalesce(sum(total_amount),0)::float8 total from campus_ops.vendor_quotations where college_id=$1 and status='pending'", [collegeId]),
  ]);
  const proof = a.n ? Math.round((100 * a.proofs) / a.n) : 0, peak = Math.max(1, ...byCat.map((c) => c.value)), pc = Object.fromEntries(pipe.map((p) => [p.status, p])) as Record<string, { n: number; total: number }>;
  const empty = a.n === 0 && pipe.length === 0 && low.length === 0;
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <div className="at-ring" data-tone={a.n === 0 ? "none" : proof >= 90 ? "good" : proof >= 60 ? "mid" : "bad"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${proof * 3.6}deg, #eee9df 0)` }}><div><b>{a.n ? `${proof}%` : "—"}</b><small>with proof</small></div></div>
        <div className="at-hbody"><small>Inventory and assets</small><h2>{a.n ? `${a.n.toLocaleString("en-IN")} assets worth ${inr(a.value)}` : "Start the college's asset register"}</h2><p>{a.n ? `${a.in_use} in use, ${a.faulty} not in use. ${a.n - a.proofs} still need a photo or invoice as proof.` : "Tag what the college owns, keep stock counts honest and follow every purchase from request to delivery."}</p>
          <div className="at-hk"><Link href={go("assets")}><b>{a.n}</b><small>assets tagged</small></Link><Link href={go("stores")} data-tone={low.length ? "bad" : undefined}><b>{low.length}</b><small>items low on stock</small></Link><Link href={go("maintenance")} data-tone={faults.length ? "mid" : undefined}><b>{faults.length}</b><small>open faults</small></Link><Link href={go("vendors")}><b>{quotes[0]?.n ?? 0}</b><small>quotes to decide</small></Link></div></div>
      </section>
      {empty && <div className="rp-starts"><Link href={go("assets")} className="rp-start"><Boxes size={22} aria-hidden /><b>Tag an asset</b><small>Computers, lab equipment, furniture.</small></Link><Link href={go("stores")} className="rp-start"><PackageCheck size={22} aria-hidden /><b>Add stock items</b><small>Consumables and spares with reorder levels.</small></Link><Link href={go("requests")} className="rp-start"><ClipboardList size={22} aria-hidden /><b>Raise a purchase request</b><small>With the quotation as proof.</small></Link><Link href={go("maintenance")} className="rp-start"><Wrench size={22} aria-hidden /><b>Log a fault</b><small>Track it until it is fixed.</small></Link></div>}
      <section className="at-panel"><div className="at-head"><h2>Purchases in motion</h2><Link href={go("requests")}>Open the board</Link></div>
        <div className="rp-pipe">{[["Requested", "requested"], ["Approved", "approved"], ["Ordered", "ordered"], ["Received", "received"]].map(([l, k], i) => <span key={k} data-i={Math.min(i, 2)}><b>{pc[k]?.n ?? 0}</b>{l}<small>{inr(pc[k]?.total ?? 0)}</small></span>)}</div></section>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Running low</h2><Link href={go("stores")}>All stock</Link></div>
          {low.length === 0 ? <p className="at-note">Every item is above its reorder level.</p> : low.map((x) => <div key={x.id} className="at-dept wide"><span>{x.name}<small>{x.qty} {x.unit} left, reorder at {x.level}</small></span><div className="at-track"><i data-tone="bad" style={{ width: `${Math.max(3, Math.min(100, (100 * x.qty) / Math.max(1, x.level)))}%` }} /></div><b>{x.qty}</b></div>)}</section>
        <section className="at-panel"><div className="at-head"><h2>Faults waiting</h2><Link href={go("maintenance")}>Maintenance</Link></div>
          {faults.length === 0 ? <p className="at-note">No open faults.</p> : <ul className="iv-list">{faults.map((f) => <li key={f.id}><em>{f.tag}</em><span><b>{f.name}</b><small>{f.issue}</small></span><time>{day(f.on)}</time></li>)}</ul>}</section>
      </div>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Value by category</h2><small>{byCat.length} categories</small></div>{byCat.length === 0 ? <p className="at-note">No assets yet.</p> : byCat.map((c) => <div key={c.category} className="at-dept wide"><span>{pretty(c.category)}<small>{c.n} asset{c.n === 1 ? "" : "s"}</small></span><div className="at-track"><i data-tone="good" style={{ width: `${(100 * c.value) / peak}%` }} /></div><b>{inr(c.value)}</b></div>)}</section>
        <section className="at-panel"><div className="at-head"><h2>Warranties ending soon</h2><small>next 90 days</small></div>
          {warranty.length === 0 ? <p className="at-note"><ShieldCheck size={15} aria-hidden style={{ display: "inline" }} /> No warranty ends in the next three months.</p> : <ul className="iv-list">{warranty.map((w) => <li key={w.id}><em>{w.tag}</em><span><b>{w.name}</b><small>Ends {day(w.until)}</small></span><time data-soon={w.days <= 30}>{w.days} days</time></li>)}</ul>}</section>
      </div>
    </div>
  );
}
