import Link from "next/link";
import { AlertTriangle, Bus, CalendarClock, Phone, ShieldCheck, Users } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Banner } from "./AcademicsScreens";
import { ink, initials } from "./people-shared";
import "./academics.css";
import "./attendance.css";
import "./campus-places.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const go = (v: string) => `/org/campus/transport?v=${v}`;
const tone = (days: number | null) => (days == null ? "none" : days < 0 ? "bad" : days <= 30 ? "warn" : "good");
const say = (days: number | null) => (days == null ? "Not set" : days < 0 ? `Expired ${-days} day${days === -1 ? "" : "s"} ago` : days === 0 ? "Expires today" : `${days} day${days === 1 ? "" : "s"} left`);

interface Route { id: string; name: string; vehicle: string | null; model: string | null; fuel: string | null; driver: string | null; phone: string | null; capacity: number; riders: number; staff: number; ins: number | null; fit: number | null; service: number | null; stops: { name: string; time: string | null }[] }
async function fleet(collegeId: string) {
  return q<Route>(
    `select r.id, r.name, r.vehicle_no vehicle, r.make_model model, r.fuel_type fuel, r.driver_name driver, r.driver_phone phone, r.capacity,
            (select count(*)::int from campus.student_services v where v.college_id=$1 and v.transport='college_bus' and v.bus_route=r.name) riders, (select count(*)::int from transport.staff_riders sr where sr.route_id=r.id) staff,
            (r.insurance_expiry - current_date)::int ins, (r.fitness_expiry - current_date)::int fit, (r.next_service_due - current_date)::int service,
            coalesce((select json_agg(json_build_object('name', s.name, 'time', to_char(s.pickup_time,'HH24:MI')) order by s.seq) from transport.stops s where s.route_id=r.id), '[]'::json) stops
       from transport.routes r where r.college_id=$1 order by r.name`, [collegeId]);
}

export async function TransportView({ collegeId, view }: { collegeId: string; view: string }) {
  if (view === "overview") return <Overview collegeId={collegeId} />;
  const routes = await fleet(collegeId);
  const seats = routes.reduce((a, r) => a + r.capacity, 0), riders = routes.reduce((a, r) => a + r.riders + r.staff, 0);
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Routes and vehicles" hint="Each bus with its driver, how full it is, whether its papers are valid, and where it stops. Open one to change its stops and riders." stats={[{ n: routes.length, l: "buses" }, { n: riders, l: "riders" }, { n: seats ? `${Math.round((100 * riders) / seats)}%` : "—", l: "seats used" }]}><Link href="/org/campus/transport/new" className="o-btn">Add a bus or route</Link></Banner>
      {routes.length === 0 ? <div className="al-empty"><b>No bus routes yet</b><p>Add your first bus and route to start assigning stops, drivers and riders.</p></div> : (
        <div className="tp-fleet">{routes.map((r) => { const used = r.riders + r.staff, pct = r.capacity ? Math.round((100 * used) / r.capacity) : 0; return (
          <article key={r.id} className="tp-bus">
            <header><span className="tp-ic"><Bus size={20} aria-hidden /></span><div><h3><Link href={`/org/campus/transport/routes/${r.id}`}>{r.name}</Link></h3><small>{[r.vehicle, r.model, r.fuel].filter(Boolean).join(" · ") || "Vehicle details not set"}</small></div></header>
            <div className="tp-seats"><div className="at-track"><i data-tone={pct > 100 ? "bad" : pct >= 85 ? "mid" : "good"} style={{ width: `${Math.min(100, pct)}%` }} /></div><span><b>{used}</b> of {r.capacity} seats{pct > 100 ? " (over capacity)" : ""}<small>{r.riders} students, {r.staff} staff</small></span></div>
            <ul className="tp-papers">{[["Insurance", r.ins], ["Fitness", r.fit], ["Service due", r.service]].map(([l, d]) => <li key={l as string} data-t={tone(d as number | null)}><span>{l as string}</span><b>{say(d as number | null)}</b></li>)}</ul>
            <ol className="tp-stops" aria-label="Stops">{r.stops.length === 0 ? <li className="tp-none">No stops added yet</li> : r.stops.slice(0, 6).map((s, i) => <li key={i}><i /><span>{s.name}</span><time>{s.time ?? ""}</time></li>)}{r.stops.length > 6 && <li className="tp-none">+{r.stops.length - 6} more stops</li>}</ol>
            <footer><span className="tp-driver"><i style={{ background: ink(r.driver ?? r.name) }} aria-hidden>{initials(r.driver ?? "?")}</i>{r.driver ?? "No driver set"}</span>{r.phone && <a href={`tel:${r.phone}`} aria-label={`Call ${r.driver}`}><Phone size={13} aria-hidden /> {r.phone}</a>}<Link href={`/org/campus/transport/routes/${r.id}`} className="o-btn o-btn-ghost">Manage</Link></footer>
          </article>); })}</div>)}
    </div>
  );
}

async function Overview({ collegeId }: { collegeId: string }) {
  const [routes, papers] = await Promise.all([fleet(collegeId), q<{ route: string; name: string; days: number }>("select r.name route, p.name, (p.expires_on - current_date)::int days from transport.route_papers p join transport.routes r on r.id=p.route_id where p.college_id=$1 and p.expires_on is not null order by p.expires_on limit 20", [collegeId])]);
  const seats = routes.reduce((a, r) => a + r.capacity, 0), riders = routes.reduce((a, r) => a + r.riders + r.staff, 0), stops = routes.reduce((a, r) => a + r.stops.length, 0);
  const alerts = [...routes.flatMap((r) => ([["Insurance", r.ins], ["Fitness certificate", r.fit], ["Service", r.service]] as [string, number | null][]).filter(([, d]) => d != null && d <= 60).map(([k, d]) => ({ route: r.name, what: k, days: d as number }))), ...papers.filter((p) => p.days <= 60).map((p) => ({ route: p.route, what: p.name, days: p.days }))].sort((a, b) => a.days - b.days);
  const ok = routes.filter((r) => (r.ins ?? -1) >= 0 && (r.fit ?? -1) >= 0).length, compliance = routes.length ? Math.round((100 * ok) / routes.length) : 0, over = routes.filter((r) => r.capacity && r.riders + r.staff > r.capacity);
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <div className="at-ring" data-tone={routes.length === 0 ? "none" : compliance === 100 ? "good" : compliance >= 70 ? "mid" : "bad"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${compliance * 3.6}deg, #eee9df 0)` }}><div><b>{routes.length ? `${compliance}%` : "—"}</b><small>buses road-ready</small></div></div>
        <div className="at-hbody"><small>Transport</small><h2>{routes.length ? `${routes.length} bus${routes.length === 1 ? "" : "es"} carrying ${riders} riders` : "Add the college's first bus"}</h2><p>{routes.length ? `${stops} stops across ${routes.length} routes. ${alerts.filter((a) => a.days < 0).length} paper${alerts.filter((a) => a.days < 0).length === 1 ? " has" : "s have"} expired and ${alerts.filter((a) => a.days >= 0).length} more fall due in the next 60 days.` : "Buses, drivers, stops and riders all live here, with a reminder before any paper expires."}</p>
          <div className="at-hk"><Link href={go("routes")}><b>{routes.length}</b><small>buses</small></Link><div><b>{seats}</b><small>seats</small></div><div><b>{seats ? `${Math.round((100 * riders) / seats)}%` : "—"}</b><small>seats used</small></div><div data-tone={over.length ? "bad" : undefined}><b>{over.length}</b><small>over capacity</small></div></div></div>
      </section>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Papers and services due</h2><small>next 60 days, and overdue</small></div>
          {alerts.length === 0 ? <p className="at-note"><ShieldCheck size={15} aria-hidden style={{ display: "inline" }} /> Every paper is valid for the next two months.</p> : <ul className="tp-alerts">{alerts.slice(0, 10).map((a, i) => <li key={i} data-t={tone(a.days)}><AlertTriangle size={15} aria-hidden /><span><b>{a.what}</b><small>{a.route}</small></span><em>{say(a.days)}</em></li>)}</ul>}</section>
        <section className="at-panel"><div className="at-head"><h2>How full each bus is</h2><Link href={go("routes")}>All buses</Link></div>
          {routes.map((r) => { const used = r.riders + r.staff, p = r.capacity ? Math.round((100 * used) / r.capacity) : 0; return <Link key={r.id} href={`/org/campus/transport/routes/${r.id}`} className="at-dept wide"><span>{r.name}<small>{used} of {r.capacity} seats · {r.stops.length} stops</small></span><div className="at-track"><i data-tone={p > 100 ? "bad" : p >= 85 ? "mid" : "good"} style={{ width: `${Math.min(100, p)}%` }} /></div><b>{p}%</b></Link>; })}</section>
      </div>
      <section className="at-panel"><div className="at-head"><h2>Drivers</h2><small>{routes.filter((r) => r.driver).length} assigned</small></div>
        <div className="tp-drivers">{routes.map((r) => <div key={r.id}><i style={{ background: ink(r.driver ?? r.name) }} aria-hidden>{initials(r.driver ?? "?")}</i><span><b>{r.driver ?? "Not assigned"}</b><small>{r.name}{r.vehicle ? ` · ${r.vehicle}` : ""}</small></span>{r.phone && <a href={`tel:${r.phone}`}><Phone size={13} aria-hidden /></a>}</div>)}</div></section>
      {routes.length === 0 && <div className="rp-starts"><Link href="/org/campus/transport/new" className="rp-start"><Bus size={22} aria-hidden /><b>Add a bus</b><small>Vehicle, driver, seats and papers.</small></Link><Link href={go("routes")} className="rp-start"><Users size={22} aria-hidden /><b>Add stops and riders</b><small>Open a route once it exists.</small></Link><Link href={go("routes")} className="rp-start"><CalendarClock size={22} aria-hidden /><b>Track service dates</b><small>Reminders before papers expire.</small></Link></div>}
    </div>
  );
}
