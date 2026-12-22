import Link from "next/link";
import { Award, CalendarHeart, Star } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Banner } from "./AcademicsScreens";
import { CampusLifeBoards } from "./OpsViewsA";
import "./academics.css";
import "./attendance.css";
import "./research.css";
import "./inventory.css";
import "./governance.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const go = (v: string) => `/org/campus/campus-life?v=${v}`;
const money = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(1)} L` : `₹${Math.round(v).toLocaleString("en-IN")}`);
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const COPY: Record<string, [string, string]> = { services: ["Surveys and grievances", "Feedback surveys and how students rated them."], certificates: ["Certificates", "Requests for bonafide, transfer and other certificates, from request to issue."], scholarships: ["Scholarships", "Every scheme students applied for, from application to money received."], clubs: ["Clubs, sports and NSS", "The college's clubs and units, and the events they held."], cocurricular: ["Co-curricular log", "What students achieved outside the classroom."] };

export async function CampusLifeView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  if (view === "overview") return <Overview collegeId={collegeId} />;
  const [k] = await q<{ surveys: number; certs: number; schol: number; clubs: number; logs: number }>(
    `select (select count(*)::int from campus_ops.surveys where college_id=$1 and status='open') surveys, (select count(*)::int from campus_ops.certificate_requests where college_id=$1 and status in ('requested','processing','ready')) certs,
            (select count(*)::int from campus_ops.scholarships where college_id=$1) schol, (select count(*)::int from campus_ops.clubs where college_id=$1) clubs, (select count(*)::int from campus_ops.cocurricular_logs where college_id=$1) logs`, [collegeId]);
  const stats = ({ services: [{ n: k.surveys, l: "open surveys" }], certificates: [{ n: k.certs, l: "waiting" }], scholarships: [{ n: k.schol, l: "applications" }], clubs: [{ n: k.clubs, l: "clubs and units" }], cocurricular: [{ n: k.logs, l: "entries" }] } as Record<string, { n: number; l: string }[]>)[view] ?? [];
  const [title, hint] = COPY[view] ?? COPY.services;
  return <div className="flex flex-col gap-5"><Banner title={title} hint={hint} stats={stats} /><CampusLifeBoards collegeId={collegeId} view={view} canEdit={canEdit} /></div>;
}

async function Overview({ collegeId }: { collegeId: string }) {
  const [[c], schol, surveys, clubs, events, wins] = await Promise.all([
    q<{ total: number; issued: number; open: number; days: number | null; students: number; logs: number }>(
      `select count(*)::int total, count(*) filter (where status='issued')::int issued, count(*) filter (where status in ('requested','processing','ready'))::int open, round(avg(issued_on - requested_on) filter (where status='issued'))::int days,
              (select count(distinct student_id)::int from campus_ops.cocurricular_logs where college_id=$1) students, (select count(*)::int from campus_ops.cocurricular_logs where college_id=$1) logs from campus_ops.certificate_requests where college_id=$1`, [collegeId]),
    q<{ status: string; n: number; total: number }>("select status, count(*)::int n, coalesce(sum(amount),0)::float8 total from campus_ops.scholarships where college_id=$1 group by 1", [collegeId]),
    q<{ id: string; title: string; audience: string; status: string; n: number; rating: number | null }>("select id, title, audience, status, responses_count n, avg_rating::float8 rating from campus_ops.surveys where college_id=$1 order by (status='open') desc, created_at desc limit 5", [collegeId]),
    q<{ category: string; clubs: number; members: number }>("select category, count(*)::int clubs, coalesce(sum(members_count),0)::int members from campus_ops.clubs where college_id=$1 group by 1 order by 3 desc", [collegeId]),
    q<{ id: string; title: string; on: Date; venue: string | null; n: number }>("select id, title, event_on \"on\", venue, participants_count n from campus_ops.campus_events where college_id=$1 and event_on >= current_date order by event_on limit 5", [collegeId]),
    q<{ id: string; who: string; activity: string; achievement: string | null }>("select l.id, s.full_name who, l.activity, l.achievement from campus_ops.cocurricular_logs l join sis.students s on s.id=l.student_id where l.college_id=$1 and coalesce(l.achievement,'')<>'' order by l.recorded_on desc nulls last limit 5", [collegeId]),
  ]);
  const sc = Object.fromEntries(schol.map((s) => [s.status, s])) as Record<string, { n: number; total: number }>, pct = c.total ? Math.round((100 * c.issued) / c.total) : 0;
  const granted = (sc.sanctioned?.total ?? 0) + (sc.disbursed?.total ?? 0), members = clubs.reduce((a, x) => a + x.members, 0), peak = Math.max(1, ...clubs.map((x) => x.members));
  const empty = c.total + schol.length + surveys.length + clubs.length + c.logs === 0;
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <div className="at-ring" data-tone={c.total === 0 ? "none" : pct >= 80 ? "good" : pct >= 50 ? "mid" : "bad"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${pct * 3.6}deg, #eee9df 0)` }}><div><b>{c.total ? `${pct}%` : "—"}</b><small>requests issued</small></div></div>
        <div className="at-hbody"><small>Student services</small><h2>{empty ? "Start student services" : `${c.open} certificate request${c.open === 1 ? "" : "s"} waiting, ${money(granted)} in scholarships sanctioned`}</h2><p>{empty ? "Certificates, scholarships, feedback surveys, clubs and achievements all land here." : `${c.days != null ? `Certificates take ${c.days} day${c.days === 1 ? "" : "s"} on average. ` : ""}${members} students belong to ${clubs.reduce((a, x) => a + x.clubs, 0)} clubs and units, and ${c.students} have an activity logged.`}</p>
          <div className="at-hk"><Link href={go("certificates")} data-tone={c.open ? "mid" : undefined}><b>{c.open}</b><small>certificates waiting</small></Link><Link href={go("scholarships")}><b>{money(granted)}</b><small>scholarships sanctioned</small></Link><Link href={go("clubs")}><b>{members}</b><small>club members</small></Link><Link href={go("cocurricular")}><b>{c.logs}</b><small>achievements logged</small></Link></div></div>
      </section>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Scholarships</h2><Link href={go("scholarships")}>Open</Link></div>
          <div className="rp-pipe">{([["Applied", "applied"], ["Verified", "verified"], ["Sanctioned", "sanctioned"], ["Disbursed", "disbursed"]] as const).map(([l, k], i) => <span key={k} data-i={Math.min(i, 2)}><b>{sc[k]?.n ?? 0}</b>{l}<small>{money(sc[k]?.total ?? 0)}</small></span>)}</div></section>
        <section className="at-panel"><div className="at-head"><h2>Surveys</h2><Link href={go("services")}>All</Link></div>
          {surveys.length === 0 ? <p className="at-note"><Star size={15} aria-hidden style={{ display: "inline" }} /> No survey yet.</p> : surveys.map((s) => <div key={s.id} className="at-dept wide"><span>{s.title}<small>{pretty(s.audience)} · {s.n} response{s.n === 1 ? "" : "s"} · {s.status}</small></span><div className="at-track"><i data-tone={(s.rating ?? 0) >= 4 ? "good" : (s.rating ?? 0) >= 3 ? "mid" : "bad"} style={{ width: `${((s.rating ?? 0) / 5) * 100}%` }} /></div><b>{s.rating != null ? s.rating.toFixed(1) : "—"}</b></div>)}</section>
      </div>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Clubs and units</h2><Link href={go("clubs")}>All clubs</Link></div>
          {clubs.length === 0 ? <p className="at-note">No club is registered.</p> : clubs.map((x) => <div key={x.category} className="at-dept wide"><span>{pretty(x.category)}<small>{x.clubs} club{x.clubs === 1 ? "" : "s"}</small></span><div className="at-track"><i data-tone="good" style={{ width: `${(100 * x.members) / peak}%` }} /></div><b>{x.members}</b></div>)}</section>
        <div className="flex flex-col gap-4">
          <section className="at-panel"><div className="at-head"><h2>Events coming up</h2><Link href={go("clubs")}>Events</Link></div>
            {events.length === 0 ? <p className="at-note"><CalendarHeart size={15} aria-hidden style={{ display: "inline" }} /> No event is scheduled.</p> : <ul className="iv-list">{events.map((e) => <li key={e.id}><em>{e.on.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</em><span><b>{e.title}</b><small>{e.venue ?? "Venue to be set"}</small></span></li>)}</ul>}</section>
          <section className="at-panel"><div className="at-head"><h2>Recent achievements</h2><Link href={go("cocurricular")}>Log</Link></div>
            {wins.length === 0 ? <p className="at-note"><Award size={15} aria-hidden style={{ display: "inline" }} /> No achievement logged yet.</p> : <ul className="iv-list">{wins.map((w) => <li key={w.id}><em>{w.who.split(" ")[0]}</em><span><b>{w.activity}</b><small>{w.achievement}</small></span></li>)}</ul>}</section>
        </div>
      </div>
    </div>
  );
}
