import Link from "next/link";
import { ArrowRight, Search, Upload } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { ink } from "./people-shared";
import { Meter } from "./AcademicsOverview";
import "./academics.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const link = (key: string, extra: Record<string, string | null | undefined> = {}) => `/org/campus/academics?v=${key}${Object.entries(extra).filter(([, v]) => v).map(([k, v]) => `&${k}=${encodeURIComponent(v!)}`).join("")}`;

/** The header every Academics screen opens with: what this is, and the few numbers that matter. */
export function Banner({ title, hint, stats, children }: { title: string; hint: string; stats?: { n: string | number; l: string }[]; children?: React.ReactNode }) {
  return (
    <section className="ac-banner"><div><h2>{title}</h2><p>{hint}</p></div>
      {stats && <div className="ac-bstats">{stats.map((s) => <div key={s.l}><b>{s.n}</b><small>{s.l}</small></div>)}</div>}{children}</section>
  );
}
export const Pills = ({ items, current, hrefOf }: { items: { key: string; label: string }[]; current: string; hrefOf: (key: string) => string }) => (
  <nav className="ac-pills">{items.map((i) => <Link key={i.key} href={hrefOf(i.key)} className={i.key === current ? "on" : ""}>{i.label}</Link>)}</nav>
);

export async function ProgrammesScreen({ collegeId, dept, departments }: { collegeId: string; dept: string | null; departments: { id: string; name: string }[] }) {
  const rows = await q<{ id: string; code: string; name: string; stream: string | null; duration_years: number; department: string | null; students: number; sections: number; courses: number; sgpa: number | null; attendance: number | null; years: number[] | null }>(
    `select p.id, p.code, p.name, p.stream, p.duration_years, d.name department,
            (select count(*)::int from sis.students s where s.program_id=p.id and s.status='active') students, (select count(*)::int from acad.sections x where x.program_id=p.id) sections,
            (select count(distinct e.course_id)::int from acad.curriculum_entries e where e.program_id=p.id) courses,
            (select round(avg(r.sgpa),2)::float8 from exam.semester_results r join sis.students s on s.id=r.student_id where s.program_id=p.id) sgpa,
            (select round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1)::float8 from att.course_attendance a join sis.students s on s.id=a.student_id where s.program_id=p.id) attendance,
            (select array_agg(c order by y) from (select y, count(distinct x.student_id)::int c from generate_series(1, greatest(p.duration_years,1)) y left join acad.sections sc on sc.program_id=p.id and ceil(sc.semester/2.0)=y left join acad.section_students x on x.section_id=sc.id group by y) t) years
       from acad.programs p left join acad.departments d on d.id=p.department_id where p.college_id=$1 and ($2::uuid is null or p.department_id=$2) order by p.name`, [collegeId, dept]);
  const students = rows.reduce((a, r) => a + r.students, 0);
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Programmes" hint="Every degree the college offers, with how many students sit in each year." stats={[{ n: rows.length, l: "programmes" }, { n: students.toLocaleString("en-IN"), l: "students" }, { n: rows.reduce((a, r) => a + r.sections, 0), l: "classes" }]} />
      <Pills items={[{ key: "", label: "All departments" }, ...departments.map((d) => ({ key: d.id, label: d.name }))]} current={dept ?? ""} hrefOf={(k) => link("programs", { dept: k })} />
      {rows.length === 0 ? <div className="al-empty"><b>No programme here</b><p>Add programmes in the ERP or import them.</p></div> : (
        <ul className="ac-progs">{rows.map((p) => { const peak = Math.max(1, ...(p.years ?? [1])); return (
          <li key={p.id} className="ac-prog" style={{ "--dc": ink(p.name) } as React.CSSProperties}>
            <div className="ac-ph"><span className="code">{p.code}{p.stream ? ` · ${p.stream}` : ""}</span><h3>{p.name}</h3><small>{p.department ?? "No department"} · {p.duration_years} years</small></div>
            <div className="ac-years" aria-label="Students in each year">{(p.years ?? []).map((c, i) => <div key={i}><i style={{ height: `${Math.max(6, (100 * c) / peak)}%` }} /><b>{c}</b><small>Y{i + 1}</small></div>)}</div>
            <div className="flex flex-col gap-2"><Meter label="Attendance" v={p.attendance} good={85} ok={75} /><div className="ac-sg"><span>Average SGPA</span><b>{p.sgpa ?? "—"}</b></div></div>
            <div className="ac-go"><Link href={link("curriculum")}>{p.courses} courses <ArrowRight size={12} aria-hidden /></Link><Link href={link("sections", { prog: p.id })}>{p.sections} classes <ArrowRight size={12} aria-hidden /></Link><Link href={link("timetable", { prog: p.id })}>Timetable <ArrowRight size={12} aria-hidden /></Link></div>
          </li>); })}</ul>)}
    </div>
  );
}

const TYPES = [["", "All types"], ["core", "Theory"], ["lab", "Lab"], ["elective", "Elective"]] as const;
export async function CoursesScreen({ collegeId, dept, text, type, departments, add }: { collegeId: string; dept: string | null; text: string; type: string; departments: { id: string; name: string }[]; add: React.ReactNode }) {
  const [rows, [tot]] = await Promise.all([
    q<{ id: string; code: string; title: string; credits: number; course_type: string; l: number; t: number; p: number; department: string | null; programmes: number }>(
      `select c.id, c.code, c.title, c.credits::float8 credits, c.course_type, c.lecture_hours l, c.tutorial_hours t, c.practical_hours p, d.code department, (select count(distinct e.program_id)::int from acad.curriculum_entries e where e.course_id=c.id) programmes
         from acad.courses c left join acad.departments d on d.id=c.department_id where c.college_id=$1 and ($2::uuid is null or c.department_id=$2) and ($3='' or c.course_type=$3) and ($4='' or c.code ilike '%'||$4||'%' or c.title ilike '%'||$4||'%') order by c.code limit 120`, [collegeId, dept, type, text]),
    q<{ n: number; labs: number; credits: number }>("select count(*)::int n, count(*) filter (where course_type='lab')::int labs, coalesce(sum(credits),0)::float8 credits from acad.courses where college_id=$1 and ($2::uuid is null or department_id=$2)", [collegeId, dept]),
  ]);
  const keep = { dept, type, q: text };
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Course catalogue" hint="Every subject, with its weekly hours split into lecture, tutorial and practical." stats={[{ n: tot.n, l: "courses" }, { n: tot.labs, l: "labs" }, { n: tot.credits, l: "total credits" }]} />
      {add}
      <form className="ac-filter" role="search"><input type="hidden" name="v" value="courses" />{dept && <input type="hidden" name="dept" value={dept} />}{type && <input type="hidden" name="type" value={type} />}
        <label><Search size={16} aria-hidden /><input name="q" defaultValue={text} placeholder="Code or title" aria-label="Search courses" /></label><button type="submit" className="o-btn">Search</button></form>
      <Pills items={[{ key: "", label: "All departments" }, ...departments.map((d) => ({ key: d.id, label: d.name }))]} current={dept ?? ""} hrefOf={(k) => link("courses", { ...keep, dept: k })} />
      <Pills items={TYPES.map(([key, label]) => ({ key, label }))} current={type} hrefOf={(k) => link("courses", { ...keep, type: k })} />
      <ul className="ac-courses">{rows.map((c) => { const sum = Math.max(1, c.l + c.t + c.p); return (
        <li key={c.id}><span className="ac-cc" data-type={c.course_type}>{c.code}</span>
          <span className="ac-ct"><b>{c.title}</b><small>{c.department ?? "—"} · {c.programmes} programme{c.programmes === 1 ? "" : "s"} · <em>{c.course_type}</em></small></span>
          <span className="ac-ltp" title={`Lecture ${c.l}, tutorial ${c.t}, practical ${c.p} hours a week`}><i style={{ flex: c.l / sum }} /><u style={{ flex: c.t / sum }} /><s style={{ flex: c.p / sum }} /></span>
          <span className="ac-cr"><b>{c.credits}</b><small>credits</small></span></li>); })}</ul>
      {rows.length === 0 && <div className="al-empty"><b>No course matches</b><p>Try another department, type or search.</p></div>}
      {rows.length === 120 && <p className="ac-note">Showing the first 120 courses. Narrow the search to see others.</p>}
      <p className="ac-legend"><i className="l" /> Lecture <i className="t" /> Tutorial <i className="p" /> Practical</p>
    </div>
  );
}

export async function CurriculumScreen({ collegeId, uploads }: { collegeId: string; uploads: { branch: string; status: string }[] }) {
  const [progs, cells] = await Promise.all([
    q<{ id: string; name: string; code: string; duration_years: number; students: number; regulations: string | null }>("select p.id, p.name, p.code, p.duration_years, (select count(*)::int from sis.students s where s.program_id=p.id and s.status='active') students, (select string_agg(distinct e.regulation, ', ') from acad.curriculum_entries e where e.program_id=p.id) regulations from acad.programs p where p.college_id=$1 order by p.name", [collegeId]),
    q<{ program_id: string; semester: number; n: number; electives: number }>("select program_id, semester, count(*)::int n, count(*) filter (where is_elective)::int electives from acad.curriculum_entries where college_id=$1 group by 1,2", [collegeId]),
  ]);
  const grid = new Map(cells.map((c) => [`${c.program_id}-${c.semester}`, c]));
  const roadmap = (name: string) => { const mine = uploads.filter((u) => u.branch.trim().toLowerCase() === name.trim().toLowerCase()); return mine.some((u) => u.status === "PUBLISHED") ? "published" : mine.length ? "draft" : "none"; };
  const published = progs.filter((p) => roadmap(p.name) === "published").length;
  const peak = Math.max(1, ...cells.map((c) => c.n));
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Curriculum map" hint="How many courses each programme teaches in each semester, and whether its syllabus roadmap is live for students." stats={[{ n: progs.length, l: "programmes" }, { n: published, l: "roadmaps live" }, { n: cells.reduce((a, c) => a + c.n, 0), l: "course placements" }]}>
        <Link href="/org/campus/curriculum" className="o-btn"><Upload size={15} aria-hidden /> Upload or review syllabuses</Link></Banner>
      <div className="ac-curr"><div className="ac-crow hd"><span>Programme</span>{[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <span key={s}>S{s}</span>)}<span>Roadmap</span></div>
        {progs.map((p) => { const rm = roadmap(p.name); return (
          <div key={p.id} className="ac-crow"><span className="ac-pn"><i style={{ background: ink(p.name) }} aria-hidden /><b>{p.name}</b><small>{p.students.toLocaleString("en-IN")} students{p.regulations ? ` · ${p.regulations}` : ""}</small></span>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => { const c = grid.get(`${p.id}-${s}`); const live = s <= p.duration_years * 2; return <span key={s} className="ac-sem" data-live={live} style={c ? { background: `rgba(67,97,238,${0.12 + 0.5 * (c.n / peak)})` } : undefined} title={c ? `${c.n} courses${c.electives ? `, ${c.electives} elective` : ""}` : live ? "No courses set" : "Not in this programme"}>{c ? c.n : live ? "·" : ""}</span>; })}
            <span><Link href="/org/campus/curriculum" className="ac-rm" data-s={rm}>{rm === "published" ? "Live" : rm === "draft" ? "Draft" : "Not uploaded"}</Link></span></div>); })}</div>
    </div>
  );
}

/** Every programme on one row, with its class for each year as a small tile. Replaces a long list of cards. */
export async function ClassesScreen({ collegeId, dept, departments }: { collegeId: string; dept: string | null; departments: { id: string; name: string }[] }) {
  const rows = await q<{ id: string; program: string; program_id: string; duration: number; semester: number; name: string; students: number; att: number | null }>(
    `select s.id, p.name program, p.id program_id, p.duration_years duration, s.semester, s.name, (select count(*)::int from acad.section_students ss where ss.section_id=s.id) students,
            (select round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1)::float8 from acad.section_students ss join att.course_attendance a on a.student_id=ss.student_id and a.college_id=$1 where ss.college_id=$1 and ss.section_id=s.id) att
       from acad.sections s join acad.programs p on p.id=s.program_id where s.college_id=$1 and ($2::uuid is null or p.department_id=$2) order by p.name, s.semester, s.name`, [collegeId, dept]);
  const progs = [...Map.groupBy(rows, (r) => r.program)];
  const low = rows.filter((r) => r.att != null && r.att < 75).length;
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Classes" hint="One row per programme, one tile per year. Tap a tile for that class's students and timetable." stats={[{ n: rows.length, l: "classes" }, { n: rows.reduce((a, r) => a + r.students, 0).toLocaleString("en-IN"), l: "students placed" }, { n: low, l: "below 75% attendance" }]} />
      <Pills items={[{ key: "", label: "All departments" }, ...departments.map((d) => ({ key: d.id, label: d.name }))]} current={dept ?? ""} hrefOf={(k) => link("sections", { dept: k })} />
      {rows.length === 0 ? <div className="al-empty"><b>No class yet</b><p>Classes are created when students are placed in sections.</p></div> : (
        <div className="ac-cgrid"><div className="ac-cr hd"><span>Programme</span>{[1, 2, 3, 4].map((y) => <span key={y}>Year {y}</span>)}</div>
          {progs.map(([name, list]) => (
            <div key={name} className="ac-cr"><span className="ac-pn"><i style={{ background: ink(name) }} aria-hidden /><b>{name}</b><small>{list.length} class{list.length === 1 ? "" : "es"}</small></span>
              {[1, 2, 3, 4].map((y) => { const here = list.filter((s) => Math.ceil(s.semester / 2) === y); return (
                <span key={y} className="ac-ccell">{here.length === 0 ? (y <= list[0].duration ? <em>—</em> : null) : here.map((s) => (
                  <Link key={s.id} href={`/org/campus/academics/classes/${s.id}`} className="ac-tile" data-tone={s.att == null ? "none" : s.att >= 85 ? "good" : s.att >= 75 ? "mid" : "bad"} title={`Sem ${s.semester} ${s.name}: ${s.students} students${s.att != null ? `, ${s.att}% attendance` : ""}`}>
                    <b>S{s.semester}{s.name}</b><small>{s.students}</small><u>{s.att != null ? `${Math.round(s.att)}%` : "–"}</u></Link>))}</span>); })}</div>))}</div>)}
    </div>
  );
}

/** Semester date ranges laid out along the year, so gaps and overlaps are visible. */
export function SemesterTimeline({ ranges }: { ranges: { label: string; start: string; end: string; tone: number }[] }) {
  if (ranges.length === 0) return null;
  const lo = Math.min(...ranges.map((r) => Date.parse(r.start))), hi = Math.max(...ranges.map((r) => Date.parse(r.end))), span = Math.max(1, hi - lo);
  const rows = [...Map.groupBy(ranges, (r) => r.label)];
  const fmt = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <section className="ac-panel"><div className="ac-head"><h2>Semesters across the year</h2><small>{fmt(new Date(lo).toISOString())} to {fmt(new Date(hi).toISOString())}</small></div>
      <ul className="ac-gantt">{rows.slice(0, 12).map(([label, rs]) => <li key={label}><span>{label}</span><div>{rs.map((r, i) => <i key={i} title={`${fmt(r.start)} to ${fmt(r.end)}`} style={{ left: `${(100 * (Date.parse(r.start) - lo)) / span}%`, width: `${Math.max(2, (100 * (Date.parse(r.end) - Date.parse(r.start))) / span)}%`, background: `hsl(${(r.tone * 47) % 360} 70% 60%)` }} />)}</div></li>)}</ul></section>
  );
}
