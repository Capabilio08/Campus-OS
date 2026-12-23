import Link from "next/link";
import { BookOpenText, ExternalLink, FlaskConical, Lightbulb, Search, Wallet } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { ink } from "./people-shared";
import { Banner, Pills } from "./AcademicsScreens";
import { OpsFormPanel } from "./OpsFormPanel";
import { createGrantAction, createPatentAction, createProjectAction, createPublicationAction } from "@/app/org/campus/ops-actions";
import "./academics.css";
import "./attendance.css";
import "./results.css";
import "./research.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
export interface ResearchParams { q?: string; year?: string; status?: string; dept?: string }
const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
const go = (v: string, extra: Record<string, string | null | undefined> = {}) => `/org/campus/research?v=${v}${Object.entries(extra).filter(([, x]) => x).map(([k, x]) => `&${k}=${encodeURIComponent(x!)}`).join("")}`;
const inr = (v: number | string | null) => { const n = Number(v ?? 0); return n >= 1e7 ? `₹${(n / 1e7).toFixed(2).replace(/\.?0+$/, "")} Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1).replace(/\.0$/, "")} L` : `₹${n.toLocaleString("en-IN")}`; };
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const day = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null);
const opt = (rows: { id: string; name: string }[]) => [{ value: "", label: "Select department" }, ...rows.map((x) => ({ value: x.id, label: x.name }))];

function Lane({ title, tone, count, children }: { title: string; tone: string; count: number; children: React.ReactNode }) {
  return <section className="rp-lane" data-t={tone}><header><b>{title}</b><em>{count}</em></header>{count === 0 ? <p className="rp-none">None</p> : children}</section>;
}
function Start({ icon: I, title, body, href }: { icon: typeof FlaskConical; title: string; body: string; href: string }) {
  return <Link href={href} className="rp-start"><I size={22} aria-hidden /><b>{title}</b><small>{body}</small></Link>;
}

export async function ResearchView({ collegeId, view, sp, canEdit }: { collegeId: string; view: string; sp: ResearchParams; canEdit: boolean }) {
  const depts = await q<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", [collegeId]);

  if (view === "projects") {
    const [rows, staff] = await Promise.all([
      q<{ id: string; title: string; dept: string | null; agency: string | null; amount: number; status: string; summary: string | null; lead: string | null; started: Date | null }>(
        `select p.id, p.title, d.name dept, p.funding_agency agency, p.funding_amount::float8 amount, p.status, p.summary, u.full_name lead, p.started_on started
           from campus_ops.research_projects p left join acad.departments d on d.id=p.department_id left join hr.staff h on h.id=p.lead_staff_id left join platform.users u on u.id=h.user_id where p.college_id=$1 order by p.created_at desc`, [collegeId]),
      canEdit ? q<{ id: string; name: string }>("select h.id, u.full_name || coalesce(' (' || d.code || ')', '') name from hr.staff h join platform.users u on u.id=h.user_id left join acad.departments d on d.id=h.department_id where h.college_id=$1 and h.kind<>'non_teaching' and h.status<>'resigned' order by u.full_name limit 400", [collegeId]) : Promise.resolve([]),
    ]);
    const lanes = [["proposed", "Proposed"], ["active", "Active"], ["on_hold", "On hold"], ["completed", "Completed"]] as const;
    const show = sp.status === "research" || sp.status === "class" ? sp.status : "";
    const classWork = show === "research" ? [] : await q<{ id: string; title: string; brief: string | null; deadline: Date | null; closed: boolean; created: Date; teacher: string | null; staff: string | null; klass: string; total: number; handed: number; graded: number; avg: number | null }>(
      `select p.id, p.title, p.brief, p.deadline_on deadline, p.closed, p.created_at created, u.full_name teacher, (select h.id from hr.staff h where h.college_id=p.college_id and h.user_id=p.created_by limit 1) staff,
              pr.name || ' · Sem ' || s.semester || ' ' || s.name klass, (select count(*)::int from acad.section_students x where x.section_id=p.section_id) total,
              (select count(*)::int from teach.submissions b where b.project_id=p.id) handed, (select count(*)::int from teach.submissions b where b.project_id=p.id and b.grade is not null) graded, (select round(avg(b.grade),1)::float8 from teach.submissions b where b.project_id=p.id and b.grade is not null) avg
         from teach.projects p join acad.sections s on s.id=p.section_id join acad.programs pr on pr.id=s.program_id left join platform.users u on u.id=p.created_by where p.college_id=$1 order by p.created_at desc limit 60`, [collegeId]);
    const [{ n: classTotal }] = await q<{ n: number }>("select count(*)::int n from teach.projects where college_id=$1", [collegeId]);
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Projects" hint="Research projects the college runs, and the projects faculty give to their classes." stats={[{ n: rows.length, l: "research projects" }, { n: classTotal, l: "student projects" }, { n: inr(rows.reduce((a, r) => a + r.amount, 0)), l: "research funding" }]} />
        <Pills items={[{ key: "", label: "Everything" }, { key: "research", label: "Research projects" }, { key: "class", label: "Student projects" }]} current={show} hrefOf={(k) => go("projects", { status: k })} />
        {canEdit && <OpsFormPanel title="Add a research project" buttonLabel="New project" submitLabel="Save project" action={createProjectAction} fields={[
          { name: "title", label: "Project title *", required: true, wide: true }, { name: "leadStaffId", label: "Lead faculty", type: "select", options: [{ value: "", label: "Select faculty" }, ...staff.map((x) => ({ value: x.id, label: x.name }))] }, { name: "departmentId", label: "Department", type: "select", options: opt(depts) },
          { name: "status", label: "Status", type: "select", defaultValue: "active", options: lanes.map(([value, label]) => ({ value, label })) }, { name: "fundingAgency", label: "Funding agency" }, { name: "fundingAmount", label: "Funding (₹)", type: "number", defaultValue: "0" }, { name: "summary", label: "Abstract", type: "textarea", wide: true }]} />}
        {show !== "class" && (rows.length === 0 ? <div className="al-empty"><b>No research projects yet</b><p>Add the first one to start tracking funding and progress.</p></div> : (
          <div className="rp-lanes">{lanes.map(([k, label]) => { const list = rows.filter((r) => r.status === k); return (
            <Lane key={k} title={label} tone={k} count={list.length}>{list.map((p) => (
              <article key={p.id} className="rp-card"><b>{p.title}</b><small>{[p.lead, p.dept].filter(Boolean).join(" · ") || "No lead set"}</small>
                {p.summary && <p>{p.summary}</p>}<div className="rp-meta">{p.amount > 0 && <em>{inr(p.amount)}</em>}{p.agency && <em>{p.agency}</em>}{p.started && <em>Since {day(p.started)}</em>}</div></article>))}</Lane>); })}</div>))}
        {show !== "research" && (
          <section><h2 className="al-year"><span>Projects given to students</span><small>assigned by faculty from their own portal</small></h2>
            {classWork.length === 0 ? <div className="al-empty"><b>No project has been given to a class yet</b><p>When a teacher assigns a project to a class, it appears here with its deadline and how many students handed it in.</p></div> : (
              <div className="rp-cw">{classWork.map((c) => { const over = !c.closed && c.deadline && c.deadline < new Date(new Date().toISOString().slice(0, 10)); const pct = c.total ? Math.round((100 * c.handed) / c.total) : 0; return (
                <article key={c.id} className="rp-card"><div className="rp-top"><span className="rp-no">{c.klass}</span><em className="rp-st" data-s={c.closed ? "closed" : over ? "over" : "open"}>{c.closed ? "Closed" : over ? "Past deadline" : "Open"}</em></div>
                  <b>{c.title}</b>{c.brief && <p>{c.brief}</p>}
                  <small>{c.staff ? <Link href={`/org/campus/faculty/${c.staff}`} className="underline">{c.teacher}</Link> : c.teacher ?? "A teacher"} · given {day(c.created)}{c.deadline ? ` · due ${day(c.deadline)}` : ""}</small>
                  <div className="rp-prog"><i><u style={{ width: `${pct}%` }} /></i><span>{c.handed} of {c.total} handed in</span></div>
                  <div className="rp-meta"><em>{c.graded} graded</em>{c.avg != null && <em>Average {c.avg}/100</em>}</div></article>); })}</div>)}</section>)}
      </div>
    );
  }

  if (view === "patents") {
    const rows = await q<{ id: string; title: string; no: string | null; inventors: string; dept: string | null; filed: Date | null; status: string; age: number | null }>(
      "select p.id, p.title, p.application_no no, p.inventors, d.name dept, p.filed_on filed, p.status, (current_date - p.filed_on)::int age from campus_ops.patents p left join acad.departments d on d.id=p.department_id where p.college_id=$1 order by p.filed_on desc nulls last, p.created_at desc", [collegeId]);
    const lanes = [["filed", "Filed"], ["published", "Published"], ["granted", "Granted"], ["rejected", "Rejected"]] as const;
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Patents" hint="From filing to grant. Every idea the college has protected." stats={[{ n: rows.length, l: "patents" }, { n: rows.filter((r) => r.status === "granted").length, l: "granted" }, { n: rows.filter((r) => r.status === "filed" || r.status === "published").length, l: "in progress" }]} />
        {canEdit && <OpsFormPanel title="Record a patent" buttonLabel="Add patent" submitLabel="Save patent" action={createPatentAction} fields={[
          { name: "title", label: "Title *", required: true, wide: true }, { name: "applicationNo", label: "Application number", placeholder: "202641001234" }, { name: "status", label: "Status", type: "select", defaultValue: "filed", options: lanes.map(([value, label]) => ({ value, label })) },
          { name: "departmentId", label: "Department", type: "select", options: opt(depts) }, { name: "filedOn", label: "Filed on", type: "date" }, { name: "inventors", label: "Inventors *", required: true, wide: true }]} />}
        {rows.length === 0 ? <div className="al-empty"><b>No patents yet</b><p>Add a filing to follow it through to grant.</p></div> : (
          <div className="rp-lanes">{lanes.map(([k, label]) => { const list = rows.filter((r) => r.status === k); return (
            <Lane key={k} title={label} tone={k} count={list.length}>{list.map((p) => (
              <article key={p.id} className="rp-card"><span className="rp-no">{p.no ?? "No application number"}</span><b>{p.title}</b><small>{p.inventors}</small><div className="rp-meta">{p.dept && <em>{p.dept}</em>}{p.filed && <em>Filed {day(p.filed)}</em>}{p.age != null && k !== "granted" && p.age > 0 && <em>{p.age >= 365 ? `${Math.floor(p.age / 365)}y ${Math.round((p.age % 365) / 30)}m` : `${Math.max(1, Math.round(p.age / 30))}m`} in process</em>}</div></article>))}</Lane>); })}</div>)}
      </div>
    );
  }

  if (view === "grants") {
    const [rows, byAgency] = await Promise.all([
      q<{ id: string; title: string; agency: string; dept: string | null; amount: number; sanctioned: Date | null; status: string }>("select g.id, g.title, g.agency, d.name dept, g.amount::float8 amount, g.sanctioned_on sanctioned, g.status from campus_ops.grants g left join acad.departments d on d.id=g.department_id where g.college_id=$1 order by g.amount desc", [collegeId]),
      q<{ agency: string; total: number; n: number }>("select agency, sum(amount)::float8 total, count(*)::int n from campus_ops.grants where college_id=$1 and status in ('sanctioned','disbursed','closed') group by agency order by 2 desc limit 6", [collegeId]),
    ]);
    const sum = (s: string[]) => rows.filter((r) => s.includes(r.status)).reduce((a, r) => a + r.amount, 0), lanes = [["applied", "Applied"], ["sanctioned", "Sanctioned"], ["disbursed", "Disbursed"], ["closed", "Closed"]] as const, peak = Math.max(1, ...byAgency.map((b) => b.total));
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Grants and funding" hint="What the college has asked for, been promised and received." stats={[{ n: inr(sum(["applied"])), l: "applied for" }, { n: inr(sum(["sanctioned", "disbursed", "closed"])), l: "sanctioned" }, { n: inr(sum(["disbursed", "closed"])), l: "received" }]} />
        {canEdit && <OpsFormPanel title="Record a grant" buttonLabel="Add grant" submitLabel="Save grant" action={createGrantAction} fields={[
          { name: "title", label: "Grant title *", required: true, wide: true }, { name: "agency", label: "Funding agency *", required: true, placeholder: "DST, AICTE, SERB" }, { name: "amount", label: "Amount (₹) *", type: "number", required: true },
          { name: "departmentId", label: "Department", type: "select", options: opt(depts) }, { name: "status", label: "Status", type: "select", defaultValue: "applied", options: lanes.map(([value, label]) => ({ value, label })) }, { name: "sanctionedOn", label: "Sanctioned on", type: "date" }]} />}
        {byAgency.length > 0 && <section className="at-panel"><div className="at-head"><h2>Who funds us</h2><small>sanctioned amount by agency</small></div>{byAgency.map((a) => <div key={a.agency} className="at-dept wide"><span>{a.agency}<small>{a.n} grant{a.n === 1 ? "" : "s"}</small></span><div className="at-track"><i data-tone="good" style={{ width: `${(100 * a.total) / peak}%` }} /></div><b>{inr(a.total)}</b></div>)}</section>}
        {rows.length === 0 ? <div className="al-empty"><b>No grants yet</b><p>Track DST, AICTE, SERB and industry grants here.</p></div> : (
          <div className="rp-lanes">{lanes.map(([k, label]) => { const list = rows.filter((r) => r.status === k); return (
            <Lane key={k} title={label} tone={k} count={list.length}>{list.map((g) => (
              <article key={g.id} className="rp-card"><span className="rp-no">{g.agency}</span><b>{g.title}</b><strong className="rp-amt">{inr(g.amount)}</strong><div className="rp-meta">{g.dept && <em>{g.dept}</em>}{g.sanctioned && <em>Sanctioned {day(g.sanctioned)}</em>}</div></article>))}</Lane>); })}</div>)}
      </div>
    );
  }

  if (view === "publications") {
    const text = (sp.q ?? "").trim().slice(0, 60), year = /^\d{4}$/.test(sp.year ?? "") ? Number(sp.year) : null, kind = ["journal", "conference", "book_chapter", "monograph"].includes(sp.status ?? "") ? sp.status! : "", dept = uuid(sp.dept);
    const [rows, years, [t]] = await Promise.all([
      q<{ id: string; title: string; authors: string; venue: string | null; kind: string; year: number | null; indexed: string | null; doi: string | null; dept: string | null }>(
        `select p.id, p.title, p.authors, p.venue, p.kind, p.published_year as year, nullif(p.indexed_in,'') indexed, p.doi, d.name dept from campus_ops.publications p left join acad.departments d on d.id=p.department_id
          where p.college_id=$1 and ($2='' or p.title ilike '%'||$2||'%' or p.authors ilike '%'||$2||'%' or p.venue ilike '%'||$2||'%') and ($3::int is null or p.published_year=$3) and ($4='' or p.kind=$4) and ($5::uuid is null or p.department_id=$5) order by p.published_year desc nulls last, p.created_at desc limit 120`, [collegeId, text, year, kind, dept]),
      q<{ y: number }>("select distinct published_year y from campus_ops.publications where college_id=$1 and published_year is not null order by 1 desc", [collegeId]),
      q<{ n: number; journals: number; indexed: number }>("select count(*)::int n, count(*) filter (where kind='journal')::int journals, count(*) filter (where coalesce(indexed_in,'')<>'')::int indexed from campus_ops.publications where college_id=$1", [collegeId]),
    ]);
    const groups = [...Map.groupBy(rows, (r) => r.year ?? 0)], keep = { q: text, year: year ? String(year) : null, status: kind, dept };
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Publications" hint="Journal papers, conference papers and book chapters by the college's faculty and students." stats={[{ n: t.n, l: "publications" }, { n: t.journals, l: "journal papers" }, { n: t.n ? `${Math.round((100 * t.indexed) / t.n)}%` : "—", l: "indexed" }]} />
        {canEdit && <OpsFormPanel title="Add a publication" buttonLabel="Add paper" submitLabel="Save publication" action={createPublicationAction} fields={[
          { name: "title", label: "Title *", required: true, wide: true }, { name: "authors", label: "Authors *", required: true, wide: true }, { name: "venue", label: "Journal or conference" },
          { name: "kind", label: "Type", type: "select", defaultValue: "journal", options: ["journal", "conference", "book_chapter", "monograph"].map((value) => ({ value, label: pretty(value) })) }, { name: "departmentId", label: "Department", type: "select", options: opt(depts) },
          { name: "publishedYear", label: "Year", type: "number", placeholder: "2026" }, { name: "indexedIn", label: "Indexed in", placeholder: "Scopus, SCI, UGC" }, { name: "doi", label: "DOI" }]} />}
        <form className="at-filter" role="search"><input type="hidden" name="v" value="publications" /><label className="grow at-search"><Search size={16} aria-hidden /><input name="q" defaultValue={text} placeholder="Title, author or journal" aria-label="Search publications" /></label>
          <select name="year" defaultValue={year ?? ""} aria-label="Year"><option value="">All years</option>{years.map((y) => <option key={y.y} value={y.y}>{y.y}</option>)}</select>
          <select name="dept" defaultValue={dept ?? ""} aria-label="Department"><option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select><button type="submit" className="o-btn">Search</button></form>
        <Pills items={[["", "All types"], ["journal", "Journals"], ["conference", "Conferences"], ["book_chapter", "Book chapters"], ["monograph", "Monographs"]].map(([key, label]) => ({ key, label }))} current={kind} hrefOf={(k) => go("publications", { ...keep, status: k })} />
        {rows.length === 0 ? <div className="al-empty"><b>{t.n ? "No publication matches" : "No publications yet"}</b><p>{t.n ? "Try other filters." : "Add papers to build the college's research record."}</p></div> : groups.map(([y, list]) => (
          <section key={y}><h2 className="al-year"><span>{y || "Year not set"}</span><small>{list.length} publication{list.length === 1 ? "" : "s"}</small></h2>
            <ul className="rp-pubs">{list.map((p) => (
              <li key={p.id}><span className="rp-kind" data-k={p.kind}>{pretty(p.kind)}</span><div><b>{p.title}</b><small>{p.authors}</small><em>{[p.venue, p.dept].filter(Boolean).join(" · ")}</em></div>
                <span className="rp-tags">{p.indexed && <u>{p.indexed}</u>}{p.doi && <a href={p.doi.startsWith("http") ? p.doi : `https://doi.org/${p.doi}`} target="_blank" rel="noopener noreferrer">DOI <ExternalLink size={11} aria-hidden /></a>}</span></li>))}</ul></section>))}
      </div>
    );
  }

  // overview
  const [[t], byYear, dept, activity, pat, grant] = await Promise.all([
    q<{ projects: number; active: number; pubs: number; indexed: number; patents: number; granted: number; grants: number; funds: number; pfunds: number; classwork: number }>(
      `select (select count(*)::int from campus_ops.research_projects where college_id=$1) projects, (select count(*)::int from campus_ops.research_projects where college_id=$1 and status='active') active,
              (select count(*)::int from campus_ops.publications where college_id=$1) pubs, (select count(*)::int from campus_ops.publications where college_id=$1 and coalesce(indexed_in,'')<>'') indexed,
              (select count(*)::int from campus_ops.patents where college_id=$1) patents, (select count(*)::int from campus_ops.patents where college_id=$1 and status='granted') granted,
              (select count(*)::int from campus_ops.grants where college_id=$1) grants, (select coalesce(sum(amount),0)::float8 from campus_ops.grants where college_id=$1 and status in ('sanctioned','disbursed','closed')) funds,
              (select coalesce(sum(funding_amount),0)::float8 from campus_ops.research_projects where college_id=$1) pfunds, (select count(*)::int from teach.projects where college_id=$1) classwork`, [collegeId]),
    q<{ y: number; n: number }>("select published_year y, count(*)::int n from campus_ops.publications where college_id=$1 and published_year is not null group by 1 order by 1 desc limit 6", [collegeId]),
    q<{ id: string; name: string; pubs: number; patents: number; projects: number; funds: number }>(
      `select d.id, d.name, (select count(*)::int from campus_ops.publications x where x.department_id=d.id) pubs, (select count(*)::int from campus_ops.patents x where x.department_id=d.id) patents, (select count(*)::int from campus_ops.research_projects x where x.department_id=d.id) projects,
              (select coalesce(sum(amount),0)::float8 from campus_ops.grants x where x.department_id=d.id and x.status in ('sanctioned','disbursed','closed')) funds from acad.departments d where d.college_id=$1`, [collegeId]),
    q<{ kind: string; title: string; at: Date }>("select * from (select 'Publication' kind, title, created_at at from campus_ops.publications where college_id=$1 union all select 'Patent', title, created_at from campus_ops.patents where college_id=$1 union all select 'Grant', title, created_at from campus_ops.grants where college_id=$1 union all select 'Project', title, created_at from campus_ops.research_projects where college_id=$1) x order by at desc limit 6", [collegeId]),
    q<{ status: string; n: number }>("select status, count(*)::int n from campus_ops.patents where college_id=$1 group by 1", [collegeId]),
    q<{ status: string; total: number }>("select status, coalesce(sum(amount),0)::float8 total from campus_ops.grants where college_id=$1 group by 1", [collegeId]),
  ]);
  const empty = t.projects + t.pubs + t.patents + t.grants + t.classwork === 0;
  const score = (d: (typeof dept)[number]) => d.pubs * 2 + d.patents * 4 + d.projects * 3 + Math.round(d.funds / 1e5), ranked = [...dept].sort((a, b) => score(b) - score(a)).filter((d) => score(d) > 0), top = Math.max(1, ...ranked.map(score));
  const peak = Math.max(1, ...byYear.map((b) => b.n)), pc = Object.fromEntries(pat.map((x) => [x.status, x.n])) as Record<string, number>, gc = Object.fromEntries(grant.map((x) => [x.status, x.total])) as Record<string, number>;
  return (
    <div className="flex flex-col gap-5">
      <section className="rp-hero"><div><small>Research and projects</small><h2>{empty ? "Start the college's research record" : `${t.pubs} publication${t.pubs === 1 ? "" : "s"}, ${t.patents} patent${t.patents === 1 ? "" : "s"}, ${t.projects} project${t.projects === 1 ? "" : "s"}`}</h2>
        <p>{empty ? "Everything a funding body, NAAC or NIRF asks about research starts here. Add the first entry in any of the four." : `${inr(t.funds)} sanctioned in grants and ${inr(t.pfunds)} of project funding. ${t.granted} patent${t.granted === 1 ? "" : "s"} granted.`}</p></div>
        <div className="at-hk"><div><b>{t.active}</b><small>active research projects</small></div><Link href={go("projects", { status: "class" })}><b>{t.classwork}</b><small>student projects from classes</small></Link><div><b>{t.pubs ? `${Math.round((100 * t.indexed) / t.pubs)}%` : "—"}</b><small>papers indexed</small></div><div><b>{inr(t.funds)}</b><small>grants sanctioned</small></div></div></section>
      {empty ? <div className="rp-starts"><Start icon={FlaskConical} title="Add a project" body="Funded or unfunded, by faculty or students." href={go("projects")} /><Start icon={BookOpenText} title="Add a publication" body="Journal, conference or book chapter." href={go("publications")} /><Start icon={Lightbulb} title="Record a patent" body="From filing to grant." href={go("patents")} /><Start icon={Wallet} title="Record a grant" body="DST, AICTE, SERB or industry." href={go("grants")} /></div> : (
        <>
          <div className="at-two">
            <section className="at-panel"><div className="at-head"><h2>Papers by year</h2><Link href={go("publications")}>All publications</Link></div>{byYear.length === 0 ? <p className="at-note">No publication has a year yet.</p> : <div className="rs-hist">{[...byYear].reverse().map((b) => <div key={b.y}><em>{b.n}</em><i data-g="b" style={{ height: `${Math.max(4, (100 * b.n) / peak)}%` }} /><small>{b.y}</small></div>)}</div>}</section>
            <section className="at-panel"><div className="at-head"><h2>Pipelines</h2></div>
              <p className="rp-pipe-h"><Link href={go("patents")}>Patents</Link></p><div className="rp-pipe">{[["Filed", pc.filed], ["Published", pc.published], ["Granted", pc.granted]].map(([l, n], i) => <span key={l as string} data-i={i}><b>{n ?? 0}</b>{l}</span>)}</div>
              <p className="rp-pipe-h"><Link href={go("grants")}>Grants</Link></p><div className="rp-pipe">{[["Applied", gc.applied], ["Sanctioned", gc.sanctioned], ["Disbursed", gc.disbursed]].map(([l, n], i) => <span key={l as string} data-i={i}><b>{inr(n as number)}</b>{l}</span>)}</div></section>
          </div>
          <div className="at-two">
            <section className="at-panel"><div className="at-head"><h2>Departments</h2><small>papers, patents, projects and funding combined</small></div>{ranked.length === 0 ? <p className="at-note">Link entries to a department to rank them here.</p> : ranked.map((d) => <Link key={d.id} href={go("publications", { dept: d.id })} className="at-dept wide"><span>{d.name}<small>{d.pubs} papers · {d.patents} patents · {d.projects} projects{d.funds ? ` · ${inr(d.funds)}` : ""}</small></span><div className="at-track"><i data-tone="good" style={{ width: `${(100 * score(d)) / top}%`, background: ink(d.name) }} /></div><b>{score(d)}</b></Link>)}</section>
            <section className="at-panel"><div className="at-head"><h2>Recently added</h2></div><ul className="rp-act">{activity.map((a, i) => <li key={i}><em data-k={a.kind}>{a.kind}</em><span>{a.title}</span><small>{day(a.at)}</small></li>)}</ul></section>
          </div>
        </>)}
    </div>
  );
}
