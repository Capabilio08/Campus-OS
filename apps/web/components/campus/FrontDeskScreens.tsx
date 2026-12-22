import Link from "next/link";
import { Bell, DoorOpen, MessageSquare, ScanLine, Users } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Banner } from "./AcademicsScreens";
import { FrontDeskBoards } from "./FrontDeskViews";
import { ink, initials } from "./people-shared";
import "./academics.css";
import "./attendance.css";
import "./research.css";
import "./inventory.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const go = (v: string) => `/org/campus/front-desk?v=${v}`;
const time = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
const ago = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`);
const COPY: Record<string, [string, string]> = {
  visitors: ["Visitors", "Who is inside the campus now, and who has already left."], passes: ["Gate passes", "QR passes for students, staff and guests, from issue to return."], security: ["Security gate", "Scan a pass, log an entry or exit, and see the gate's history."],
  circulars: ["Circulars and notices", "Announcements to everyone or to one audience. Pinned notices stay on top."], ptm: ["Parent-teacher meets", "Meetings by day, with the parent informed by SMS."], inbox: ["Messaging inbox", "Internal messages to a group or to one staff member."],
};

export async function FrontDeskView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  if (view === "overview") return <Overview collegeId={collegeId} />;
  const [k] = await q<{ inside: number; today: number; active: number; out: number; circ: number; ptm: number; msgs: number; scans: number }>(
    `select (select count(*)::int from campus_ops.visitors where college_id=$1 and checked_out_at is null) inside, (select count(*)::int from campus_ops.visitors where college_id=$1 and checked_in_at >= date_trunc('day', now() at time zone 'Asia/Kolkata')) today,
            (select count(*)::int from campus_ops.gate_passes where college_id=$1 and status in ('issued','exited')) active, (select count(*)::int from campus_ops.gate_passes where college_id=$1 and status='exited') out,
            (select count(*)::int from campus_ops.circulars where college_id=$1) circ, (select count(*)::int from campus_ops.ptm_meetings where college_id=$1 and status='scheduled') ptm, (select count(*)::int from campus_ops.inbox_messages where college_id=$1) msgs,
            (select count(*)::int from campus_ops.gate_scan_logs where college_id=$1 and created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata')) scans`, [collegeId]);
  const stats = ({ visitors: [{ n: k.inside, l: "inside now" }, { n: k.today, l: "today" }], passes: [{ n: k.active, l: "active" }, { n: k.out, l: "off campus now" }], security: [{ n: k.scans, l: "scans today" }], circulars: [{ n: k.circ, l: "published" }], ptm: [{ n: k.ptm, l: "upcoming" }], inbox: [{ n: k.msgs, l: "messages" }] } as Record<string, { n: string | number; l: string }[]>)[view] ?? [];
  const [title, hint] = COPY[view] ?? COPY.visitors;
  return <div className="flex flex-col gap-5"><Banner title={title} hint={hint} stats={stats} /><FrontDeskBoards collegeId={collegeId} view={view} canEdit={canEdit} /></div>;
}

async function Overview({ collegeId }: { collegeId: string }) {
  const [inside, [c], out, scans, notices, ptms] = await Promise.all([
    q<{ id: string; name: string; purpose: string; who: string | null; mins: number }>("select id, visitor_name name, purpose, meeting_with who, (extract(epoch from now() - checked_in_at) / 60)::int mins from campus_ops.visitors where college_id=$1 and checked_out_at is null order by checked_in_at limit 6", [collegeId]),
    q<{ today: number; passes: number; scans: number; sms: number; failed: number }>(
      `select (select count(*)::int from campus_ops.visitors where college_id=$1 and checked_in_at >= date_trunc('day', now() at time zone 'Asia/Kolkata')) today, (select count(*)::int from campus_ops.gate_passes where college_id=$1 and status in ('issued','exited')) passes,
              (select count(*)::int from campus_ops.gate_scan_logs where college_id=$1 and created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata')) scans, (select count(*)::int from campus_ops.sms_logs where college_id=$1 and created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata')) sms,
              (select count(*)::int from campus_ops.sms_logs where college_id=$1 and created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') and delivery_status in ('failed','undelivered')) failed`, [collegeId]),
    q<{ id: string; name: string; kind: string; at: Date | null; reason: string | null }>("select id, person_name name, kind, exited_at at, reason from campus_ops.gate_passes where college_id=$1 and status='exited' order by exited_at desc nulls last limit 6", [collegeId]),
    q<{ id: string; action: string; subject: string; actor: string | null; at: Date }>("select id, action, subject_name subject, actor_name actor, created_at at from campus_ops.gate_scan_logs where college_id=$1 order by created_at desc limit 7", [collegeId]),
    q<{ id: string; title: string; audience: string; pinned: boolean; on: Date }>("select id, title, audience, pinned, published_on \"on\" from campus_ops.circulars where college_id=$1 order by pinned desc, published_on desc limit 4", [collegeId]),
    q<{ id: string; who: string; on: Date; slot: string | null }>("select p.id, coalesce(s.full_name, p.parent_name, 'Department meeting') who, p.scheduled_on \"on\", p.slot_time slot from campus_ops.ptm_meetings p left join sis.students s on s.id=p.student_id where p.college_id=$1 and p.status='scheduled' and p.scheduled_on >= current_date order by p.scheduled_on, p.slot_time limit 4", [collegeId]),
  ]);
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <div className="at-ring" data-tone={inside.length ? "mid" : "good"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${(c.today ? Math.min(100, (100 * inside.length) / c.today) : 0) * 3.6}deg, #eee9df 0)` }}><div><b>{inside.length}</b><small>visitors inside</small></div></div>
        <div className="at-hbody"><small>Front desk</small><h2>{inside.length ? `${inside.length} visitor${inside.length === 1 ? " is" : "s are"} on campus, ${out.length} student${out.length === 1 ? " is" : "s are"} out on a pass` : "The gate is quiet right now"}</h2><p>{c.today} visitor{c.today === 1 ? "" : "s"} came today, {c.scans} gate scan{c.scans === 1 ? "" : "s"} were logged and {c.sms} SMS went to parents{c.failed ? `, ${c.failed} failed` : ""}.</p>
          <div className="at-hk"><Link href={go("visitors")}><b>{c.today}</b><small>visitors today</small></Link><Link href={go("passes")}><b>{c.passes}</b><small>active passes</small></Link><Link href={go("security")}><b>{c.scans}</b><small>gate scans today</small></Link><Link href={go("inbox")} data-tone={c.failed ? "bad" : undefined}><b>{c.sms}</b><small>parent SMS today</small></Link></div></div>
      </section>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>On campus now</h2><Link href={go("visitors")}>Check in or out</Link></div>
          {inside.length === 0 ? <p className="at-note"><Users size={15} aria-hidden style={{ display: "inline" }} /> No visitor is inside.</p> : inside.map((v) => <div key={v.id} className="at-watch"><i className="fb-av" style={{ background: ink(v.name) }} aria-hidden>{initials(v.name)}</i><span><b>{v.name}</b><small>{v.purpose}{v.who ? ` · meeting ${v.who}` : ""}</small></span><em data-tone={v.mins > 180 ? "bad" : "good"}>{ago(Math.max(0, v.mins))}</em></div>)}</section>
        <section className="at-panel"><div className="at-head"><h2>Out on a pass</h2><Link href={go("passes")}>All passes</Link></div>
          {out.length === 0 ? <p className="at-note"><DoorOpen size={15} aria-hidden style={{ display: "inline" }} /> Nobody is out on a pass.</p> : out.map((p) => <div key={p.id} className="at-watch"><i className="fb-av" style={{ background: ink(p.name) }} aria-hidden>{initials(p.name)}</i><span><b>{p.name}</b><small>{p.reason ?? p.kind}</small></span><em data-tone="mid">{p.at ? `since ${time(p.at)}` : "out"}</em></div>)}</section>
      </div>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Gate timeline</h2><Link href={go("security")}>Security desk</Link></div>
          {scans.length === 0 ? <p className="at-note"><ScanLine size={15} aria-hidden style={{ display: "inline" }} /> No scans yet.</p> : <ol className="fb-tl">{scans.map((s) => <li key={s.id}><i aria-hidden>{s.action.slice(0, 2).toUpperCase()}</i><div><b>{s.subject}</b><small>{s.action.replace(/_/g, " ")}{s.actor ? ` · by ${s.actor}` : ""}</small></div><time>{time(s.at)}</time></li>)}</ol>}</section>
        <div className="flex flex-col gap-4">
          <section className="at-panel"><div className="at-head"><h2>Notice board</h2><Link href={go("circulars")}>All notices</Link></div>
            {notices.length === 0 ? <p className="at-note"><Bell size={15} aria-hidden style={{ display: "inline" }} /> Nothing published.</p> : <ul className="iv-list">{notices.map((n) => <li key={n.id}><em>{n.pinned ? "Pinned" : n.audience}</em><span><b>{n.title}</b></span><time>{n.on.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</time></li>)}</ul>}</section>
          <section className="at-panel"><div className="at-head"><h2>Parent meets ahead</h2><Link href={go("ptm")}>Schedule</Link></div>
            {ptms.length === 0 ? <p className="at-note"><MessageSquare size={15} aria-hidden style={{ display: "inline" }} /> No meeting is scheduled.</p> : <ul className="iv-list">{ptms.map((p) => <li key={p.id}><em>{p.on.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</em><span><b>{p.who}</b><small>{p.slot ?? "Time to be confirmed"}</small></span></li>)}</ul>}</section>
        </div>
      </div>
    </div>
  );
}
