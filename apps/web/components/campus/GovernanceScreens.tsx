import Link from "next/link";
import { CheckCircle2, CircleDashed, ShieldAlert } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Banner } from "./AcademicsScreens";
import { CommitteesBoards } from "./OpsViewsA";
import "./academics.css";
import "./attendance.css";
import "./research.css";
import "./inventory.css";
import "./governance.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const go = (v: string) => `/org/campus/committees?v=${v}`;
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const day = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const REQUIRED = [["anti_ragging", "Anti-ragging committee", "Required by UGC and AICTE"], ["iqac", "IQAC", "Required for NAAC accreditation"], ["grievance", "Grievance redressal cell", "Required by UGC"], ["womens_cell", "Women's cell and ICC", "Required under the POSH Act"], ["discipline", "Discipline committee", "Handles misconduct cases"]] as const;
const COPY: Record<string, [string, string]> = { committees: ["Committees", "Every committee, who sits on it and how many cases it is handling."], meetings: ["Meetings and minutes", "Meetings held, what was decided and which actions are still pending."], complaints: ["Complaints", "Cases filed with the committees, by where they stand. Anonymous reports are protected."] };

export async function CommitteesView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  if (view === "overview") return <Overview collegeId={collegeId} />;
  const [k] = await q<{ committees: number; members: number; meetings: number; open: number; actions: number }>(
    `select (select count(*)::int from campus_ops.committees where college_id=$1 and active) committees, (select count(*)::int from campus_ops.committee_members where college_id=$1) members, (select count(*)::int from campus_ops.committee_meetings where college_id=$1) meetings,
            (select count(*)::int from campus_ops.complaints where college_id=$1 and status in ('open','under_review','action_taken')) open, (select count(*)::int from campus_ops.committee_meetings where college_id=$1 and action_status<>'completed') actions`, [collegeId]);
  const stats = ({ committees: [{ n: k.committees, l: "committees" }, { n: k.members, l: "members" }], meetings: [{ n: k.meetings, l: "meetings held" }, { n: k.actions, l: "with actions pending" }], complaints: [{ n: k.open, l: "cases open" }] } as Record<string, { n: number; l: string }[]>)[view] ?? [];
  const [title, hint] = COPY[view] ?? COPY.committees;
  return <div className="flex flex-col gap-5"><Banner title={title} hint={hint} stats={stats} /><CommitteesBoards collegeId={collegeId} view={view} canEdit={canEdit} /></div>;
}

async function Overview({ collegeId }: { collegeId: string }) {
  const [com, cases, cats, meetings, [k]] = await Promise.all([
    q<{ kind: string; name: string; members: number; recent: number; open: number }>(
      `select c.kind, c.name, (select count(*)::int from campus_ops.committee_members m where m.committee_id=c.id) members, (select count(*)::int from campus_ops.committee_meetings x where x.committee_id=c.id and x.met_on >= current_date - 365) recent,
              (select count(*)::int from campus_ops.complaints x where x.committee_id=c.id and x.status in ('open','under_review','action_taken')) open from campus_ops.committees c where c.college_id=$1 and c.active order by c.name`, [collegeId]),
    q<{ status: string; n: number; oldest: number | null }>("select status, count(*)::int n, max(current_date - created_at::date)::int oldest from campus_ops.complaints where college_id=$1 group by 1", [collegeId]),
    q<{ category: string; n: number }>("select category, count(*)::int n from campus_ops.complaints where college_id=$1 and status in ('open','under_review','action_taken') group by 1 order by 2 desc", [collegeId]),
    q<{ id: string; title: string; committee: string; on: Date; status: string }>("select m.id, m.title, c.name committee, m.met_on \"on\", m.action_status status from campus_ops.committee_meetings m join campus_ops.committees c on c.id=m.committee_id where m.college_id=$1 order by m.met_on desc limit 6", [collegeId]),
    q<{ members: number; meetings: number; actions: number }>("select (select count(*)::int from campus_ops.committee_members where college_id=$1) members, (select count(*)::int from campus_ops.committee_meetings where college_id=$1 and met_on >= current_date - 365) meetings, (select count(*)::int from campus_ops.committee_meetings where college_id=$1 and action_status<>'completed') actions", [collegeId]),
  ]);
  const checks = REQUIRED.map(([kind, label, why]) => { const c = com.find((x) => x.kind === kind); return { kind, label, why, c, set: !!c, staffed: (c?.members ?? 0) >= 3, met: (c?.recent ?? 0) >= 1 }; });
  const score = checks.reduce((a, x) => a + (x.set ? 1 : 0) + (x.staffed ? 1 : 0) + (x.met ? 1 : 0), 0), pct = Math.round((100 * score) / (REQUIRED.length * 3));
  const cs = Object.fromEntries(cases.map((c) => [c.status, c])) as Record<string, { n: number; oldest: number | null }>;
  const open = (cs.open?.n ?? 0) + (cs.under_review?.n ?? 0) + (cs.action_taken?.n ?? 0), oldest = Math.max(cs.open?.oldest ?? 0, cs.under_review?.oldest ?? 0), peak = Math.max(1, ...cats.map((c) => c.n));
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <div className="at-ring" data-tone={pct >= 90 ? "good" : pct >= 50 ? "mid" : "bad"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${pct * 3.6}deg, #eee9df 0)` }}><div><b>{pct}%</b><small>compliance</small></div></div>
        <div className="at-hbody"><small>Committees and compliance</small><h2>{pct === 100 ? "Every required committee is in place" : `${checks.filter((x) => !x.set).length} required committee${checks.filter((x) => !x.set).length === 1 ? " is" : "s are"} missing`}</h2><p>An inspector looks for five statutory committees, each with at least three members and a meeting held in the last year. {open} case{open === 1 ? " is" : "s are"} open{oldest ? `, the oldest for ${oldest} days` : ""}.</p>
          <div className="at-hk"><Link href={go("committees")}><b>{com.length}</b><small>committees</small></Link><div><b>{k.members}</b><small>members</small></div><Link href={go("meetings")}><b>{k.meetings}</b><small>meetings this year</small></Link><Link href={go("complaints")} data-tone={open ? "mid" : undefined}><b>{open}</b><small>open cases</small></Link></div></div>
      </section>
      <section className="at-panel"><div className="at-head"><h2>The five required committees</h2><Link href={go("committees")}>Manage</Link></div>
        <div className="gv-req">{checks.map((x) => (
          <article key={x.kind} data-ok={x.set && x.staffed && x.met}><h3>{x.label}</h3><p>{x.why}</p>
            <ul><li data-d={x.set}>{x.set ? <CheckCircle2 size={15} aria-hidden /> : <CircleDashed size={15} aria-hidden />} {x.set ? "Constituted" : "Not constituted yet"}</li><li data-d={x.staffed}>{x.staffed ? <CheckCircle2 size={15} aria-hidden /> : <CircleDashed size={15} aria-hidden />} {x.c ? `${x.c.members} member${x.c.members === 1 ? "" : "s"}${x.staffed ? "" : ", needs 3"}` : "No members"}</li><li data-d={x.met}>{x.met ? <CheckCircle2 size={15} aria-hidden /> : <CircleDashed size={15} aria-hidden />} {x.met ? "Met in the last year" : "No meeting in a year"}</li></ul>
            {!x.set && <Link href={go("committees")} className="o-btn o-btn-ghost">Set it up</Link>}</article>))}</div></section>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Cases by where they stand</h2><Link href={go("complaints")}>All cases</Link></div>
          <div className="rp-pipe">{[["Open", cs.open?.n], ["Under review", (cs.under_review?.n ?? 0) + (cs.action_taken?.n ?? 0)], ["Resolved", cs.resolved?.n]].map(([l, n], i) => <span key={l as string} data-i={i}><b>{n ?? 0}</b>{l}</span>)}</div>
          <div className="at-head" style={{ marginTop: 16 }}><h2>Open by type</h2></div>
          {cats.length === 0 ? <p className="at-note"><ShieldAlert size={15} aria-hidden style={{ display: "inline" }} /> No open case.</p> : cats.map((c) => <div key={c.category} className="at-dept wide"><span>{pretty(c.category)}</span><div className="at-track"><i data-tone="mid" style={{ width: `${(100 * c.n) / peak}%` }} /></div><b>{c.n}</b></div>)}</section>
        <section className="at-panel"><div className="at-head"><h2>Recent meetings</h2><Link href={go("meetings")}>Minutes</Link></div>
          {meetings.length === 0 ? <p className="at-note">No meeting has been recorded.</p> : <ul className="iv-list">{meetings.map((m) => <li key={m.id}><em data-s={m.status}>{m.status === "completed" ? "Done" : m.status === "in_progress" ? "In progress" : "To do"}</em><span><b>{m.title}</b><small>{m.committee}</small></span><time>{day(m.on)}</time></li>)}</ul>}
          {k.actions > 0 && <p className="gv-note">{k.actions} meeting{k.actions === 1 ? " has" : "s have"} action items not yet done.</p>}</section>
      </div>
    </div>
  );
}
