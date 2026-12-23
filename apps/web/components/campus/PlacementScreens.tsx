import Link from "next/link";
import { ArrowLeft, CalendarDays, Download, Globe, MapPin } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { ink, initials } from "./people-shared";
import { Banner, Pills } from "./AcademicsScreens";
import { ApplicationStatusButtons, DriveStatusButtons, RecordSelectionPanel, RecordVisitPanel } from "./PlacementsForms";
import "./academics.css";
import "./attendance.css";
import "./results.css";
import "./placements.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
export interface PlacementsParams { dept?: string; drive?: string; status?: string }
const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
const go = (v: string, extra: Record<string, string | null | undefined> = {}) => `/org/campus/placements?v=${v}${Object.entries(extra).filter(([, x]) => x).map(([k, x]) => `&${k}=${encodeURIComponent(x!)}`).join("")}`;
const lpa = (v: number | string | null) => (v == null || Number(v) <= 0 ? null : `₹${Number(v).toFixed(1).replace(/\.0$/, "")} LPA`);
const day = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Date not set");
const LANES = [["planned", "Planned"], ["registration_open", "Registration open"], ["ongoing", "Happening now"], ["completed", "Completed"]] as const;
const STAGES = [["applied", "Registered"], ["shortlisted", "Shortlisted"], ["offered", "Selected"], ["rejected", "Out"]] as const;

function Mark({ name, size = 40 }: { name: string; size?: number }) {
  return <i className="pc-mark" style={{ background: ink(name), width: size, height: size }} aria-hidden>{initials(name)}</i>;
}
function Funnel({ reg, short, sel }: { reg: number; short: number; sel: number }) {
  const max = Math.max(1, reg);
  return <div className="pc-funnel">{[["Registered", reg], ["Shortlisted", short + sel], ["Selected", sel]].map(([l, v], i) => <div key={l as string}><span>{l}</span><i data-i={i} style={{ width: `${Math.max(3, (100 * (v as number)) / max)}%` }} /><b>{v}</b></div>)}</div>;
}

export async function PlacementsView({ collegeId, view, sp, canEdit = false }: { collegeId: string; view: string; sp: PlacementsParams; canEdit?: boolean }) {
  const dept = uuid(sp.dept), drive = uuid(sp.drive);
  const depts = await q<{ id: string; code: string; name: string }>("select id, code, name from acad.departments where college_id=$1 order by name", [collegeId]);

  if (view === "drives") {
    if (drive) return <DriveDetail collegeId={collegeId} id={drive} canEdit={canEdit} />;
    const drives = await q<{ id: string; company: string; role: string; ctc: number | null; pkg: string | null; on: Date | null; status: string; venue: string | null; visit: string; reg: number; short: number; sel: number }>(
      `select d.id, co.name company, d.role, d.ctc_lpa::float8 ctc, d.package_text pkg, d.drive_on "on", d.status, d.venue, d.visit_type visit,
              (select count(*)::int from placement.applications a where a.drive_id=d.id) reg, (select count(*)::int from placement.applications a where a.drive_id=d.id and a.status='shortlisted') short, (select count(*)::int from placement.applications a where a.drive_id=d.id and a.status='offered') sel
         from placement.drives d join placement.companies co on co.id=d.company_id where d.college_id=$1 order by d.drive_on nulls last, co.name`, [collegeId]);
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Company visits" hint="Every drive, laid out by where it is in its life. Open one to see who registered and who got through." stats={[{ n: drives.length, l: "drives" }, { n: drives.filter((d) => d.status === "registration_open").length, l: "open for registration" }, { n: drives.reduce((a, d) => a + d.sel, 0), l: "students selected" }]} />
        {canEdit && <RecordVisitPanel />}
        <div className="pc-lanes">{LANES.map(([k, label]) => { const list = drives.filter((d) => d.status === k); return (
          <section key={k} className="pc-lane" data-k={k}><header><b>{label}</b><em>{list.length}</em></header>
            {list.length === 0 ? <p className="pc-empty">None</p> : list.map((d) => (
              <Link key={d.id} href={go("drives", { drive: d.id })} className="pc-drive"><span className="pc-dh"><Mark name={d.company} size={34} /><span><b>{d.company}</b><small>{d.role}</small></span></span>
                <span className="pc-meta"><em>{lpa(d.ctc) ?? d.pkg ?? "CTC not set"}</em><em><CalendarDays size={11} aria-hidden /> {day(d.on)}</em></span>
                <Funnel reg={d.reg} short={d.short} sel={d.sel} /></Link>))}</section>); })}</div>
      </div>
    );
  }

  if (view === "registrations") {
    const stage = ["applied", "shortlisted", "offered", "rejected"].includes(sp.status ?? "") ? sp.status! : "";
    const [drives, counts, rows] = await Promise.all([
      q<{ id: string; company: string; role: string }>("select d.id, co.name company, d.role from placement.drives d join placement.companies co on co.id=d.company_id where d.college_id=$1 order by d.drive_on desc nulls last, co.name", [collegeId]),
      q<{ status: string; n: number }>("select a.status, count(*)::int n from placement.applications a join sis.students s on s.id=a.student_id left join acad.programs p on p.id=s.program_id where a.college_id=$1 and ($2::uuid is null or p.department_id=$2) and ($3::uuid is null or a.drive_id=$3) group by 1", [collegeId, dept, drive]),
      q<{ app: string; id: string; name: string; roll: string | null; dept: string | null; sgpa: number | null; company: string; role: string; status: string }>(
        `select a.id app, s.id, s.full_name name, coalesce(s.roll_no, s.admission_no) roll, d.code dept, (select round(avg(r.sgpa),2)::float8 from exam.semester_results r where r.student_id=s.id) sgpa, co.name company, dr.role, a.status
           from placement.applications a join sis.students s on s.id=a.student_id join placement.drives dr on dr.id=a.drive_id join placement.companies co on co.id=dr.company_id left join acad.programs p on p.id=s.program_id left join acad.departments d on d.id=p.department_id
          where a.college_id=$1 and ($2::uuid is null or p.department_id=$2) and ($3::uuid is null or a.drive_id=$3) and ($4='' or a.status=$4) order by a.updated_at desc limit 80`, [collegeId, dept, drive, stage]),
    ]);
    const c = Object.fromEntries(counts.map((x) => [x.status, x.n])) as Record<string, number>, total = counts.reduce((a, x) => a + x.n, 0);
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Registrations" hint="Every student's progress through every drive. Move a student to the next stage with one tap." stats={[{ n: total, l: "registrations" }, { n: (c.shortlisted ?? 0) + (c.offered ?? 0), l: "shortlisted" }, { n: c.offered ?? 0, l: "selected" }]} />
        <div className="at-bands">{[["", "Everyone", total, "all"], ...STAGES.map(([k, l]) => [k, l, c[k] ?? 0, k === "offered" ? "good" : k === "rejected" ? "bad" : k === "shortlisted" ? "warn" : "all"])].map(([k, l, n, tn]) => <Link key={k as string} href={go("registrations", { dept, drive, status: k as string })} data-tone={tn} data-on={stage === k}><b>{n}</b><small>{l}</small></Link>)}</div>
        <form className="at-filter"><input type="hidden" name="v" value="registrations" />{stage && <input type="hidden" name="status" value={stage} />}
          <select name="drive" defaultValue={drive ?? ""} aria-label="Drive"><option value="">All drives</option>{drives.map((d) => <option key={d.id} value={d.id}>{d.company} · {d.role}</option>)}</select>
          <select name="dept" defaultValue={dept ?? ""} aria-label="Department"><option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select><button type="submit" className="o-btn">Apply</button></form>
        {rows.length === 0 ? <div className="al-empty"><b>No registrations match</b><p>Change the filters.</p></div> : <ul className="pc-rows">{rows.map((r) => (
          <li key={r.app}><Link href={`/org/campus/students/${r.id}`} className="at-who"><i style={{ background: ink(r.name) }} aria-hidden>{initials(r.name)}</i><span><b>{r.name}</b><small>{r.roll ?? "—"} · {r.dept ?? "—"}{r.sgpa ? ` · SGPA ${r.sgpa}` : ""}</small></span></Link>
            <span className="pc-co"><b>{r.company}</b><small>{r.role}</small></span><span className="pc-stage" data-s={r.status}>{STAGES.find(([k]) => k === r.status)?.[1] ?? r.status}</span>{canEdit ? <ApplicationStatusButtons applicationId={r.app} current={r.status} /> : <span />}</li>))}</ul>}
        {rows.length === 80 && <p className="at-note">Showing the 80 most recent. Filter to see others.</p>}
      </div>
    );
  }

  if (view === "selected") {
    const [drives, offers, [t]] = await Promise.all([
      q<{ id: string; company: string; role: string; pkg: string | null }>("select d.id, co.name company, d.role, coalesce(d.package_text, case when d.ctc_lpa > 0 then d.ctc_lpa::text || ' LPA' end) pkg from placement.drives d join placement.companies co on co.id=d.company_id where d.college_id=$1 order by d.drive_on desc nulls last, co.name", [collegeId]),
      q<{ id: string; name: string; roll: string | null; dept: string | null; sgpa: number | null; company: string; role: string; ctc: number | null; pkg: string | null; on: Date | null }>(
        `select s.id, s.full_name name, coalesce(s.roll_no, s.admission_no) roll, d.code dept, (select round(avg(r.sgpa),2)::float8 from exam.semester_results r where r.student_id=s.id) sgpa, co.name company, dr.role, dr.ctc_lpa::float8 ctc, dr.package_text pkg, dr.drive_on "on"
           from placement.applications a join sis.students s on s.id=a.student_id join placement.drives dr on dr.id=a.drive_id join placement.companies co on co.id=dr.company_id left join acad.programs p on p.id=s.program_id left join acad.departments d on d.id=p.department_id
          where a.college_id=$1 and a.status='offered' and ($2::uuid is null or p.department_id=$2) and ($3::uuid is null or dr.id=$3) order by dr.ctc_lpa desc nulls last, s.full_name limit 90`, [collegeId, dept, drive]),
      q<{ n: number; students: number; top: number | null; avg: number | null; median: number | null }>(`select count(*)::int n, count(distinct a.student_id)::int students, max(dr.ctc_lpa)::float8 top, round(avg(dr.ctc_lpa),2)::float8 avg, (percentile_cont(0.5) within group (order by dr.ctc_lpa))::float8 median from placement.applications a join placement.drives dr on dr.id=a.drive_id join sis.students s on s.id=a.student_id left join acad.programs p on p.id=s.program_id where a.college_id=$1 and a.status='offered' and ($2::uuid is null or p.department_id=$2) and ($3::uuid is null or dr.id=$3)`, [collegeId, dept, drive]),
    ]);
    const exportHref = `/api/campus/placements/selected${dept || drive ? `?${new URLSearchParams({ ...(dept ? { dept } : {}), ...(drive ? { drive } : {}) })}` : ""}`;
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Selected candidates" hint="The offer wall. Highest packages first." stats={[{ n: t.students, l: "students placed" }, { n: lpa(t.top) ?? "—", l: "highest" }, { n: lpa(t.avg) ?? "—", l: "average" }, { n: lpa(t.median) ?? "—", l: "median" }]}><a href={exportHref} className="o-btn o-btn-ghost"><Download size={14} aria-hidden /> Download list</a></Banner>
        {canEdit && <RecordSelectionPanel drives={drives} />}
        <form className="at-filter"><input type="hidden" name="v" value="selected" />
          <select name="drive" defaultValue={drive ?? ""} aria-label="Drive"><option value="">All drives</option>{drives.map((d) => <option key={d.id} value={d.id}>{d.company} · {d.role}</option>)}</select>
          <select name="dept" defaultValue={dept ?? ""} aria-label="Department"><option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select><button type="submit" className="o-btn">Apply</button></form>
        {offers.length === 0 ? <div className="al-empty"><b>No one selected yet</b><p>Selections appear here as students are marked Selected.</p></div> : <div className="pc-wall">{offers.map((o, i) => (
          <Link key={o.id + o.company} href={`/org/campus/students/${o.id}`} className="pc-offer" data-top={i < 3 && !dept && !drive}><Mark name={o.name} size={46} /><span><b>{o.name}</b><small>{o.roll ?? "—"} · {o.dept ?? "—"}{o.sgpa ? ` · SGPA ${o.sgpa}` : ""}</small></span><em>{lpa(o.ctc) ?? o.pkg ?? "—"}</em><u>{o.role} at {o.company}</u></Link>))}</div>}
        {offers.length === 90 && <p className="at-note">Showing the top 90. Filter or download the full list.</p>}
      </div>
    );
  }

  if (view === "companies") {
    const cos = await q<{ id: string; name: string; sector: string | null; city: string | null; website: string | null; drives: number; reg: number; sel: number; best: number | null; roles: { id: string; role: string }[] }>(
      `select co.id, co.name, co.sector, co.city, co.website, (select count(*)::int from placement.drives d where d.company_id=co.id) drives,
              (select count(*)::int from placement.applications a join placement.drives d on d.id=a.drive_id where d.company_id=co.id) reg, (select count(*)::int from placement.applications a join placement.drives d on d.id=a.drive_id where d.company_id=co.id and a.status='offered') sel,
              (select max(d.ctc_lpa)::float8 from placement.drives d where d.company_id=co.id) best, coalesce((select json_agg(json_build_object('id', d.id, 'role', d.role) order by d.drive_on desc) from placement.drives d where d.company_id=co.id), '[]'::json) roles
         from placement.companies co where co.college_id=$1 order by 7 desc, co.name`, [collegeId]);
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Recruiters" hint="Companies that have visited, and how many of your students they have taken." stats={[{ n: cos.length, l: "companies" }, { n: cos.filter((c) => c.sel > 0).length, l: "have hired" }, { n: cos.reduce((a, c) => a + c.sel, 0), l: "offers" }]} />
        <div className="pc-cos">{cos.map((c) => (
          <article key={c.id} className="pc-co-card"><div className="pc-dh"><Mark name={c.name} size={48} /><span><b>{c.name}</b><small>{[c.sector, c.city].filter(Boolean).join(" · ") || "—"}</small></span></div>
            <dl><div><dt>Hired</dt><dd>{c.sel}</dd></div><div><dt>Registered</dt><dd>{c.reg}</dd></div><div><dt>Best CTC</dt><dd>{lpa(c.best) ?? "—"}</dd></div></dl>
            <div className="pc-roles">{c.roles.slice(0, 4).map((r) => <Link key={r.id} href={go("drives", { drive: r.id })}>{r.role}</Link>)}</div>
            {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className="pc-web"><Globe size={12} aria-hidden /> {c.website.replace(/^https?:\/\//, "")}</a>}</article>))}</div>
      </div>
    );
  }

  // overview
  return <Overview collegeId={collegeId} />;
}

async function DriveDetail({ collegeId, id, canEdit }: { collegeId: string; id: string; canEdit: boolean }) {
  const [d] = await q<{ company: string; website: string | null; role: string; ctc: number | null; pkg: string | null; on: Date | null; closes: Date | null; status: string; venue: string | null; visit: string; min_cgpa: number | null; branches: string[] | null; skills: string[] | null; eligibility: string | null }>(
    "select co.name company, co.website, d.role, d.ctc_lpa::float8 ctc, d.package_text pkg, d.drive_on \"on\", d.registration_closes closes, d.status, d.venue, d.visit_type visit, d.min_cgpa::float8 min_cgpa, d.eligible_branches branches, d.skills, d.eligibility from placement.drives d join placement.companies co on co.id=d.company_id where d.id=$1 and d.college_id=$2", [id, collegeId]);
  if (!d) return <div className="al-empty"><b>Drive not found</b><p><Link href={go("drives")}>Back to company visits</Link></p></div>;
  const cands = await q<{ app: string; id: string; name: string; roll: string | null; dept: string | null; sgpa: number | null; status: string }>(
    `select a.id app, s.id, s.full_name name, coalesce(s.roll_no, s.admission_no) roll, dp.code dept, (select round(avg(r.sgpa),2)::float8 from exam.semester_results r where r.student_id=s.id) sgpa, a.status
       from placement.applications a join sis.students s on s.id=a.student_id left join acad.programs p on p.id=s.program_id left join acad.departments dp on dp.id=p.department_id where a.drive_id=$1 and a.college_id=$2 order by s.full_name`, [id, collegeId]);
  const by = (s: string) => cands.filter((c) => c.status === s);
  const sel = by("offered").length, short = by("shortlisted").length;
  return (
    <div className="flex flex-col gap-5">
      <Link href={go("drives")} className="at-back"><ArrowLeft size={15} aria-hidden /> All company visits</Link>
      <section className="pc-hero"><Mark name={d.company} size={64} /><div><small>{d.status.replace(/_/g, " ")} · {d.visit.replace(/_/g, " ")}</small><h2>{d.company}</h2><p>{d.role}</p></div>{canEdit && <DriveStatusButtons driveId={id} current={d.status} />}</section>
      <div className="at-facts">
        <div><small>Package</small><b>{lpa(d.ctc) ?? d.pkg ?? "Not set"}</b><em>{d.pkg && d.ctc ? d.pkg : ""}</em></div><div><small>Date</small><b>{day(d.on)}</b><em>{d.closes ? `Registration closes ${day(d.closes)}` : ""}</em></div>
        <div><small>Where</small><b><MapPin size={13} aria-hidden /> {d.venue ?? "Not set"}</b>{d.website && <em>{d.website.replace(/^https?:\/\//, "")}</em>}</div><div><small>Eligibility</small><b>{d.min_cgpa ? `CGPA ${d.min_cgpa}+` : "Open to all"}</b><em>{d.branches?.length ? d.branches.join(", ") : "All branches"}</em></div></div>
      {(d.skills?.length || d.eligibility) ? <p className="pc-skills">{d.skills?.map((s) => <em key={s}>{s}</em>)}{d.eligibility && <span>{d.eligibility}</span>}</p> : null}
      <section className="ac-panel"><div className="ac-head"><h2>How the drive went</h2><small>{cands.length} registered</small></div><Funnel reg={cands.length} short={short} sel={sel} /></section>
      <div className="pc-stages">{STAGES.map(([k, l]) => (
        <section key={k} className="at-panel" data-s={k}><div className="at-head"><h2>{l}</h2><small>{by(k).length}</small></div>
          {by(k).length === 0 ? <p className="at-note">No one.</p> : <ul>{by(k).map((c) => <li key={c.app}><Link href={`/org/campus/students/${c.id}`} className="at-who"><i style={{ background: ink(c.name) }} aria-hidden>{initials(c.name)}</i><span><b>{c.name}</b><small>{c.roll ?? "—"} · {c.dept ?? "—"}{c.sgpa ? ` · ${c.sgpa}` : ""}</small></span></Link>{canEdit && <ApplicationStatusButtons applicationId={c.app} current={c.status} />}</li>)}</ul>}</section>))}</div>
    </div>
  );
}

async function Overview({ collegeId }: { collegeId: string }) {
  const [[k], bands, dept, recruiters, upcoming] = await Promise.all([
    q<{ companies: number; drives: number; reg: number; short: number; sel: number; offers: number; students: number; placed: number; top: number | null; avg: number | null; median: number | null }>(
      `select (select count(*)::int from placement.companies where college_id=$1) companies, (select count(*)::int from placement.drives where college_id=$1) drives,
              count(*)::int reg, count(*) filter (where a.status in ('shortlisted','offered'))::int short, count(*) filter (where a.status='offered')::int sel, count(*) filter (where a.status='offered')::int offers,
              count(distinct a.student_id)::int students, count(distinct a.student_id) filter (where a.status='offered')::int placed,
              max(dr.ctc_lpa) filter (where a.status='offered')::float8 top, round(avg(dr.ctc_lpa) filter (where a.status='offered'),2)::float8 avg, (percentile_cont(0.5) within group (order by dr.ctc_lpa) filter (where a.status='offered'))::float8 median
         from placement.applications a join placement.drives dr on dr.id=a.drive_id where a.college_id=$1`, [collegeId]),
    q<{ b: string; n: number }>("select case when dr.ctc_lpa < 4 then '< 4' when dr.ctc_lpa < 6 then '4 to 6' when dr.ctc_lpa < 8 then '6 to 8' when dr.ctc_lpa < 12 then '8 to 12' else '12+' end b, count(*)::int n from placement.applications a join placement.drives dr on dr.id=a.drive_id where a.college_id=$1 and a.status='offered' group by 1", [collegeId]),
    q<{ id: string; name: string; students: number; placed: number }>("select d.id, d.name, count(distinct a.student_id)::int students, count(distinct a.student_id) filter (where a.status='offered')::int placed from acad.departments d join acad.programs p on p.department_id=d.id join sis.students s on s.program_id=p.id join placement.applications a on a.student_id=s.id where d.college_id=$1 group by d.id, d.name order by 4 desc", [collegeId]),
    q<{ company: string; n: number; top: number | null }>("select co.name company, count(*)::int n, max(dr.ctc_lpa)::float8 top from placement.applications a join placement.drives dr on dr.id=a.drive_id join placement.companies co on co.id=dr.company_id where a.college_id=$1 and a.status='offered' group by co.id, co.name order by 2 desc, 3 desc nulls last limit 6", [collegeId]),
    q<{ id: string; company: string; role: string; on: Date; ctc: number | null; reg: number; status: string }>("select d.id, co.name company, d.role, d.drive_on \"on\", d.ctc_lpa::float8 ctc, (select count(*)::int from placement.applications a where a.drive_id=d.id) reg, d.status from placement.drives d join placement.companies co on co.id=d.company_id where d.college_id=$1 and d.drive_on >= current_date and d.status<>'cancelled' order by d.drive_on limit 5", [collegeId]),
  ]);
  const rate = k.students ? Math.round((1000 * k.placed) / k.students) / 10 : null;
  const order = ["< 4", "4 to 6", "6 to 8", "8 to 12", "12+"], peak = Math.max(1, ...bands.map((b) => b.n));
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <div className="at-ring" data-tone={rate == null ? "none" : rate >= 70 ? "good" : rate >= 40 ? "mid" : "bad"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${(rate ?? 0) * 3.6}deg, #eee9df 0)` }}><div><b>{rate == null ? "—" : `${rate}%`}</b><small>placed</small></div></div>
        <div className="at-hbody"><small>Training and placements</small><h2>{k.placed} of {k.students} registered students have an offer</h2><p>{k.companies} companies across {k.drives} drives. {k.students - k.placed} students are still looking.</p>
          <div className="at-hk"><div><b>{lpa(k.top) ?? "—"}</b><small>highest package</small></div><div><b>{lpa(k.avg) ?? "—"}</b><small>average</small></div><div><b>{lpa(k.median) ?? "—"}</b><small>median</small></div><div><b>{k.offers}</b><small>offers made</small></div></div></div>
      </section>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>The funnel</h2><Link href={go("registrations")}>See students</Link></div><Funnel reg={k.reg} short={k.short - k.sel} sel={k.sel} />
          <p className="at-legend">{k.reg ? `${Math.round((100 * k.short) / k.reg)}% of registrations were shortlisted, and ${Math.round((100 * k.sel) / Math.max(1, k.short))}% of the shortlisted were selected.` : "No registrations yet."}</p></section>
        <section className="at-panel"><div className="at-head"><h2>What offers pay</h2><small>CTC in LPA</small></div>
          <div className="rs-hist">{order.map((o) => { const n = bands.find((b) => b.b === o)?.n ?? 0; return <div key={o}><em>{n}</em><i data-g="b" style={{ height: `${Math.max(4, (100 * n) / peak)}%` }} /><small>{o}</small></div>; })}</div></section>
      </div>
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>By department</h2><small>students placed of those registered</small></div>
          {dept.map((d) => { const p = d.students ? Math.round((100 * d.placed) / d.students) : 0; return <Link key={d.id} href={go("registrations", { dept: d.id })} className="at-dept wide"><span>{d.name}<small>{d.placed} of {d.students} placed</small></span><div className="at-track"><i data-tone={p >= 70 ? "good" : p >= 40 ? "mid" : "bad"} style={{ width: `${p}%` }} /></div><b>{p}%</b></Link>; })}</section>
        <div className="flex flex-col gap-4">
          <section className="at-panel"><div className="at-head"><h2>Coming up</h2><Link href={go("drives")}>All visits</Link></div>
            {upcoming.length === 0 ? <p className="at-note">No upcoming drive. Record a company visit.</p> : <ol className="pc-up">{upcoming.map((u) => <li key={u.id}><Link href={go("drives", { drive: u.id })}><span className="ac-date"><b>{u.on.getDate()}</b><small>{u.on.toLocaleDateString("en-IN", { month: "short" })}</small></span><span><b>{u.company}</b><small>{u.role} · {lpa(u.ctc) ?? "CTC TBA"} · {u.reg} registered</small></span></Link></li>)}</ol>}</section>
          <section className="at-panel"><div className="at-head"><h2>Top recruiters</h2><Link href={go("companies")}>All</Link></div>{recruiters.map((r) => <div key={r.company} className="at-watch"><Mark name={r.company} size={32} /><span><b>{r.company}</b><small>best {lpa(r.top) ?? "—"}</small></span><em data-tone="good">{r.n} offers</em></div>)}</section>
        </div>
      </div>
    </div>
  );
}
export { Pills };
