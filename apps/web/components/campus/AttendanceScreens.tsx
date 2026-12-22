import Link from "next/link";
import { Search } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { istNow, istToday, isoWeekday } from "@/lib/campus/teaching-time";
import { ink, initials } from "./people-shared";
import { Banner, Pills } from "./AcademicsScreens";
import { departmentHealth } from "./AcademicsOverview";
import { LiveClasses } from "./LiveClasses";
import { ClassSessionDetail } from "./ClassSession";
import "./attendance.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const LINE = 75;
const tone = (v: number | null) => (v == null ? "none" : v >= 85 ? "good" : v >= LINE ? "mid" : "bad");
const go = (v: string, extra: Record<string, string | null | undefined> = {}) => `/org/campus/attendance?v=${v}${Object.entries(extra).filter(([, x]) => x).map(([k, x]) => `&${k}=${encodeURIComponent(x!)}`).join("")}`;
export interface AttParams { date?: string; prog?: string; sec?: string; q?: string; dept?: string; band?: string; open?: string; only?: string; show?: string }
const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

function Ring({ pct, size = 150, label }: { pct: number | null; size?: number; label: string }) {
  return <div className="at-ring" data-tone={tone(pct)} style={{ width: size, height: size, background: `conic-gradient(var(--rc) ${(pct ?? 0) * 3.6}deg, #eee9df 0)` }}><div><b>{pct == null ? "—" : `${pct}%`}</b><small>{label}</small></div></div>;
}

export async function OverviewScreen({ collegeId }: { collegeId: string }) {
  const [[k], trend, depts, low, [st]] = await Promise.all([
    q<{ students: number; pct: number | null; critical: number; risk: number; border: number; today_taken: number; today_total: number }>(
      `with per as (select student_id, 100.0*sum(classes_attended)/nullif(sum(classes_held),0) p from att.course_attendance where college_id=$1 group by student_id)
       select (select count(*)::int from sis.students where college_id=$1 and status='active') students,
              (select round(100.0*sum(classes_attended)/nullif(sum(classes_held),0),1)::float8 from att.course_attendance where college_id=$1) pct,
              (select count(*)::int from per where p < 60) critical, (select count(*)::int from per where p >= 60 and p < 70) risk, (select count(*)::int from per where p >= 70 and p < ${LINE}) border,
              (select count(*)::int from acad.timetable_slots t where t.college_id=$1 and t.weekday=extract(isodow from (now() at time zone 'Asia/Kolkata')::date)::int and exists (select 1 from att.sessions s where s.offering_id=t.offering_id and s.held_on=(now() at time zone 'Asia/Kolkata')::date and s.period=t.period)) today_taken,
              (select count(*)::int from acad.timetable_slots t where t.college_id=$1 and t.weekday=extract(isodow from (now() at time zone 'Asia/Kolkata')::date)::int) today_total`, [collegeId]),
    q<{ day: string; scheduled: number; taken: number; present: number | null }>(
      `select to_char(d,'YYYY-MM-DD') as day, (select count(*)::int from acad.timetable_slots t where t.college_id=$1 and t.weekday=extract(isodow from d)::int) scheduled,
              (select count(*)::int from att.sessions s where s.college_id=$1 and s.held_on=d::date) taken,
              (select round(100.0*count(*) filter (where m.present)/nullif(count(*),0),1)::float8 from att.sessions s join att.marks m on m.session_id=s.id where s.college_id=$1 and s.held_on=d::date) present
         from generate_series((now() at time zone 'Asia/Kolkata')::date - 13, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d order by d`, [collegeId]),
    departmentHealth(collegeId),
    q<{ name: string; pct: number; students: number; below: number }>(
      `select p.name, round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1)::float8 pct, count(distinct a.student_id)::int students,
              (select count(*)::int from (select a2.student_id from att.course_attendance a2 join sis.students s2 on s2.id=a2.student_id where a2.college_id=$1 and s2.program_id=p.id group by a2.student_id having 100.0*sum(a2.classes_attended)/nullif(sum(a2.classes_held),0) < ${LINE}) x) below
         from att.course_attendance a join sis.students s on s.id=a.student_id join acad.programs p on p.id=s.program_id where a.college_id=$1 group by p.id, p.name order by pct limit 5`, [collegeId]),
    q<{ total: number; present: number; absent: number; leave: number }>(
      `select (select count(*)::int from hr.staff where college_id=$1 and status<>'resigned') total, count(*) filter (where a.status='present')::int present, count(*) filter (where a.status='absent')::int absent, count(*) filter (where a.status in ('half_day','on_leave'))::int leave
         from hr.staff_attendance a where a.college_id=$1 and a.day=(now() at time zone 'Asia/Kolkata')::date`, [collegeId]),
  ]);
  const days = trend.filter((d) => d.scheduled > 0);
  const flagged = k.critical + k.risk + k.border;
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <Ring pct={k.pct} label="college attendance" />
        <div className="at-hbody"><small>Attendance</small><h2>{k.pct == null ? "No attendance yet" : k.pct >= LINE ? "The college is above the 75% line" : "The college is below the 75% line"}</h2>
          <p>{k.students.toLocaleString("en-IN")} active students. {flagged.toLocaleString("en-IN")} {flagged === 1 ? "is" : "are"} under {LINE}%.</p>
          <div className="at-hk"><Link href={go("shortage", { band: "critical" })} data-tone="bad"><b>{k.critical}</b><small>critical, under 60%</small></Link><Link href={go("shortage", { band: "risk" })} data-tone="mid"><b>{k.risk}</b><small>at risk, 60 to 70%</small></Link><Link href={go("shortage", { band: "border" })} data-tone="warn"><b>{k.border}</b><small>borderline, 70 to 75%</small></Link>
            <div><b>{k.today_total ? `${k.today_taken}/${k.today_total}` : "—"}</b><small>classes taken today</small></div></div></div>
      </section>

      <LiveClasses collegeId={collegeId} title="Today across the college" />

      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Attendance taken, last 14 days</h2><small>Share of scheduled classes whose attendance was submitted</small></div>
          {days.length === 0 ? <p className="at-note">No classes were scheduled.</p> : <div className="at-bars">{days.map((d) => { const pct = Math.round((100 * d.taken) / d.scheduled); return (
            <div key={d.day} title={`${d.day}: ${d.taken} of ${d.scheduled} classes${d.present != null ? `, ${d.present}% present` : ""}`}><em>{d.present != null ? `${Math.round(d.present)}%` : ""}</em><i data-tone={pct >= 90 ? "good" : pct >= 50 ? "mid" : "bad"} style={{ height: `${Math.max(4, pct)}%` }} /><small>{d.day.slice(8)}</small></div>); })}</div>}
          <p className="at-legend"><i data-tone="good" /> 90% or more taken <i data-tone="mid" /> half or more <i data-tone="bad" /> mostly missing. The figure above each bar is the share of students present.</p></section>
        <section className="at-panel"><div className="at-head"><h2>Departments</h2><small>against the {LINE}% line</small></div>
          {depts.filter((d) => d.attendance != null).sort((a, b) => (a.attendance ?? 0) - (b.attendance ?? 0)).map((d) => (
            <Link key={d.id} href={go("programs", { dept: d.id })} className="at-dept"><span>{d.name}</span><div className="at-track"><i data-tone={tone(d.attendance)} style={{ width: `${d.attendance}%` }} /><u style={{ left: `${LINE}%` }} /></div><b>{d.attendance}%</b></Link>))}</section>
      </div>

      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Programmes to watch</h2><Link href={go("programs")}>All programmes</Link></div>
          {low.map((p) => <Link key={p.name} href={go("shortage", { prog: p.name })} className="at-watch"><i style={{ background: ink(p.name) }} aria-hidden /><span><b>{p.name}</b><small>{p.students} students · {p.below} under {LINE}%</small></span><em data-tone={tone(p.pct)}>{p.pct}%</em></Link>)}</section>
        <section className="at-panel"><div className="at-head"><h2>Staff today</h2><Link href={go("staff")}>Open roster</Link></div>
          {st.total === 0 ? <p className="at-note">No staff.</p> : <><div className="at-seg"><i data-k="p" style={{ flex: st.present }} /><i data-k="l" style={{ flex: st.leave }} /><i data-k="a" style={{ flex: st.absent }} /><i data-k="u" style={{ flex: Math.max(0, st.total - st.present - st.leave - st.absent) }} /></div>
            <p className="at-counts"><span><b>{st.present}</b> present</span><span><b>{st.leave}</b> leave or half day</span><span><b>{st.absent}</b> absent</span><span><b>{Math.max(0, st.total - st.present - st.leave - st.absent)}</b> not marked</span></p></>}</section>
      </div>
    </div>
  );
}

/** Every class of a day as a card on a period timeline, with who is in or out. */
export async function ClassesScreen({ collegeId, sp, departments }: { collegeId: string; sp: AttParams; departments: { id: string; name: string }[] }) {
  const today = istToday();
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const dept = uuid(sp.dept), only = sp.only === "missing", now = istNow();
  const rows = await q<{ offering_id: string; period: number; starts: string | null; ends: string | null; code: string; title: string; label: string; room: string | null; teacher: string | null; covered: boolean; taken: boolean; present: number; total: number; department: string | null }>(
    `select t.offering_id, t.period, to_char(pd.starts_at,'HH24:MI') starts, to_char(pd.ends_at,'HH24:MI') ends, c.code, c.title, pr.name || ' · Sem ' || s.semester || ' ' || s.name label, t.room,
            (select u.full_name from platform.users u where u.id = coalesce(sb.substitute_faculty_id, t.faculty_id, o.faculty_id)) teacher, (sb.id is not null) covered, (ses.id is not null) taken,
            coalesce((select count(*) filter (where m.present)::int from att.marks m where m.session_id=ses.id),0) present, coalesce((select count(*)::int from att.marks m where m.session_id=ses.id),0) total, d.name department
       from acad.timetable_slots t join acad.offerings o on o.id=t.offering_id join acad.courses c on c.id=o.course_id join acad.sections s on s.id=t.section_id join acad.programs pr on pr.id=s.program_id left join acad.departments d on d.id=pr.department_id
       left join acad.periods pd on pd.college_id=t.college_id and pd.period=t.period left join acad.substitutions sb on sb.offering_id=t.offering_id and sb.on_date=$2::date and sb.period=t.period
       left join att.sessions ses on ses.offering_id=t.offering_id and ses.held_on=$2::date and ses.period=t.period
      where t.college_id=$1 and t.weekday=$3 and ($4::uuid is null or pr.department_id=$4) order by t.period, d.name, c.code`, [collegeId, date, isoWeekday(date), dept]);
  const past = (r: (typeof rows)[number]) => date < today || (date === today && !!r.ends && r.ends < now);
  const missed = rows.filter((r) => !r.taken && past(r)).length, taken = rows.filter((r) => r.taken).length;
  const shown = only ? rows.filter((r) => !r.taken && past(r)) : rows;
  const byPeriod = [...Map.groupBy(shown, (r) => r.period)];
  const keep = { date, dept, only: only ? "missing" : null };
  const shift = (n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const open = sp.open?.includes("_") ? sp.open.split("_") : null;
  if (open && /^[0-9a-f-]{36}$/i.test(open[0]) && Number.isInteger(Number(open[1]))) return <ClassSessionDetail collegeId={collegeId} offeringId={open[0]} date={date} period={Number(open[1])} backHref={go("timetable", keep)} showHref={(x) => go("timetable", { ...keep, open: sp.open, show: x })} show={sp.show} />;
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Class attendance" hint="Every class on the timetable for the day, and whether its attendance has been taken." stats={[{ n: rows.length, l: "classes" }, { n: taken, l: "taken" }, { n: missed, l: "missed" }]} />
      <form className="at-filter"><input type="hidden" name="v" value="timetable" />
        <nav><Link href={go("timetable", { ...keep, date: shift(-1) })} aria-label="Previous day">‹</Link><input type="date" name="date" defaultValue={date} aria-label="Date" /><Link href={go("timetable", { ...keep, date: shift(1) })} aria-label="Next day">›</Link><Link href={go("timetable", { dept, only: keep.only })}>Today</Link></nav>
        <select name="dept" defaultValue={dept ?? ""} aria-label="Department"><option value="">All departments</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <label><input type="checkbox" name="only" value="missing" defaultChecked={only} /> Only missed</label><button type="submit" className="o-btn">Apply</button></form>
      {rows.length === 0 ? <div className="al-empty"><b>No classes this day</b><p>Nothing is on the timetable for {new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" })}.</p></div> : shown.length === 0 ? <div className="al-empty"><b>Nothing missed</b><p>Every class that has finished has its attendance.</p></div> : (
        <ol className="at-timeline">{byPeriod.map(([p, list]) => (
          <li key={p}><div className="at-pt"><b>P{p}</b><small>{list[0].starts ?? ""}</small><small>{list[0].ends ?? ""}</small></div>
            <div className="at-cards">{list.map((r) => { const st = r.taken ? "done" : !past(r) && r.starts && r.starts <= now && date === today ? "now" : past(r) ? "missed" : "next"; const key = `${r.offering_id}_${r.period}`; return (
              <Link key={key} href={go("timetable", { ...keep, open: key })} className="at-card" data-s={st}>
                <span className="at-st">{st === "done" ? `${r.present}/${r.total} present` : st === "now" ? "Happening now" : st === "missed" ? "Not taken" : "Later"}</span><b>{r.code} · {r.title}</b><small>{r.label}</small><small>{r.teacher ?? "No teacher"}{r.covered ? " (covering)" : ""}{r.room ? ` · ${r.room}` : ""}</small>
                {r.taken && r.total > 0 && <i data-tone={tone((100 * r.present) / r.total)}><u style={{ width: `${(100 * r.present) / r.total}%` }} /></i>}</Link>); })}</div></li>))}</ol>)}
    </div>
  );
}

export async function ShortageScreen({ collegeId, sp }: { collegeId: string; sp: AttParams }) {
  const text = (sp.q ?? "").trim().slice(0, 60), band = ["critical", "risk", "border"].includes(sp.band ?? "") ? sp.band! : "";
  const [lo, hi] = band === "critical" ? [0, 60] : band === "risk" ? [60, 70] : band === "border" ? [70, LINE] : [0, LINE];
  const prog = (sp.prog ?? "").trim().slice(0, 80);
  const [rows, [t]] = await Promise.all([
    q<{ id: string; roll: string | null; name: string; programme: string | null; held: number; attended: number; pct: number }>(
      `select s.id, coalesce(s.roll_no, s.admission_no) roll, s.full_name name, p.name programme, sum(a.classes_held)::int held, sum(a.classes_attended)::int attended, round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1)::float8 pct
         from att.course_attendance a join sis.students s on s.id=a.student_id left join acad.programs p on p.id=s.program_id
        where a.college_id=$1 and s.status='active' and ($2='' or s.full_name ilike '%'||$2||'%' or s.roll_no ilike '%'||$2||'%' or s.admission_no ilike '%'||$2||'%') and ($3='' or p.name=$3)
        group by s.id, p.name having 100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0) >= $4 and 100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0) < $5 order by pct, s.full_name limit 80`, [collegeId, text, prog, lo, hi]),
    q<{ critical: number; risk: number; border: number }>(`with per as (select student_id, 100.0*sum(classes_attended)/nullif(sum(classes_held),0) p from att.course_attendance where college_id=$1 group by student_id) select count(*) filter (where p<60)::int critical, count(*) filter (where p>=60 and p<70)::int risk, count(*) filter (where p>=70 and p<${LINE})::int border from per`, [collegeId]),
  ]);
  const keep = { q: text, prog };
  const need = (r: { held: number; attended: number }) => Math.max(1, Math.ceil((0.75 * r.held - r.attended) / 0.25));
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Attendance shortage" hint="Students under the 75% line, and how many classes in a row each needs to attend to get back." stats={[{ n: t.critical + t.risk + t.border, l: "students under 75%" }]} />
      <div className="at-bands">{[["", "Everyone", t.critical + t.risk + t.border, "all"], ["critical", "Critical", t.critical, "bad"], ["risk", "At risk", t.risk, "mid"], ["border", "Borderline", t.border, "warn"]].map(([k, l, n, tn]) => (
        <Link key={k as string} href={go("shortage", { ...keep, band: k as string })} data-tone={tn} data-on={band === k}><b>{n}</b><small>{l}{k === "critical" ? " · under 60%" : k === "risk" ? " · 60 to 70%" : k === "border" ? " · 70 to 75%" : ""}</small></Link>))}</div>
      <form className="at-filter"><input type="hidden" name="v" value="shortage" />{band && <input type="hidden" name="band" value={band} />}{prog && <input type="hidden" name="prog" value={prog} />}
        <label className="grow"><Search size={16} aria-hidden /><input name="q" defaultValue={text} placeholder="Name, roll number or admission number" aria-label="Search students" /></label><button type="submit" className="o-btn">Search</button>{prog && <Link href={go("shortage", { q: text, band })} className="o-btn o-btn-ghost">{prog} ✕</Link>}</form>
      {rows.length === 0 ? <div className="al-empty"><b>{t.critical + t.risk + t.border === 0 ? "Everyone is at or above 75%" : "No student matches"}</b><p>Try another band or search.</p></div> : (
        <ul className="at-list">{rows.map((r) => (
          <li key={r.id}><Link href={`/org/campus/students/${r.id}`} className="at-who"><i style={{ background: ink(r.name) }} aria-hidden>{initials(r.name)}</i><span><b>{r.name}</b><small>{r.roll ?? "—"} · {r.programme ?? "No programme"}</small></span></Link>
            <div className="at-track"><i data-tone={r.pct < 60 ? "bad" : "mid"} style={{ width: `${r.pct}%` }} /><u style={{ left: `${LINE}%` }} /></div>
            <span className="at-pct" data-tone={r.pct < 60 ? "bad" : "mid"}>{r.pct}%</span><span className="at-need">{r.attended} of {r.held} classes<small>needs {need(r)} in a row</small></span></li>))}</ul>)}
      {rows.length === 80 && <p className="at-note">Showing the 80 lowest. Narrow with a search or a band.</p>}
    </div>
  );
}

export async function ProgrammesScreen({ collegeId, dept, departments }: { collegeId: string; dept: string | null; departments: { id: string; name: string }[] }) {
  const rows = await q<{ id: string; name: string; department: string | null; pct: number; students: number; below: number }>(
    `select p.id, p.name, d.name department, round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1)::float8 pct, count(distinct a.student_id)::int students,
            (select count(*)::int from (select a2.student_id from att.course_attendance a2 join sis.students s2 on s2.id=a2.student_id where a2.college_id=$1 and s2.program_id=p.id group by a2.student_id having 100.0*sum(a2.classes_attended)/nullif(sum(a2.classes_held),0) < ${LINE}) x) below
       from att.course_attendance a join sis.students s on s.id=a.student_id join acad.programs p on p.id=s.program_id left join acad.departments d on d.id=p.department_id
      where a.college_id=$1 and ($2::uuid is null or p.department_id=$2) group by p.id, p.name, d.name order by d.name, pct`, [collegeId, dept]);
  const groups = [...Map.groupBy(rows, (r) => r.department ?? "No department")];
  const avg = rows.length ? Math.round(10 * rows.reduce((a, r) => a + r.pct, 0) / rows.length) / 10 : null;
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Attendance by programme" hint="Each bar is one programme's attendance. The line marks 75%." stats={[{ n: rows.length, l: "programmes" }, { n: avg == null ? "—" : `${avg}%`, l: "average" }, { n: rows.filter((r) => r.pct < LINE).length, l: "under 75%" }]} />
      <Pills items={[{ key: "", label: "All departments" }, ...departments.map((d) => ({ key: d.id, label: d.name }))]} current={dept ?? ""} hrefOf={(k) => go("programs", { dept: k })} />
      {groups.map(([name, list]) => (
        <section key={name} className="at-panel"><div className="at-head"><h2>{name}</h2><small>{list.length} programme{list.length === 1 ? "" : "s"}</small></div>
          {list.map((p) => <Link key={p.id} href={go("shortage", { prog: p.name })} className="at-dept wide"><span>{p.name}<small>{p.students} students · {p.below} under {LINE}%</small></span><div className="at-track"><i data-tone={tone(p.pct)} style={{ width: `${p.pct}%` }} /><u style={{ left: `${LINE}%` }} /></div><b>{p.pct}%</b></Link>)}</section>))}
      {rows.length === 0 && <div className="al-empty"><b>No attendance recorded yet</b><p>Programme figures appear once classes are taken.</p></div>}
    </div>
  );
}

export const StaffBanner = ({ total, present }: { total: number; present: number }) => <Banner title="Staff attendance" hint="Who is in today, with login and logout times. Admins can log people in and out." stats={[{ n: total, l: "staff" }, { n: present, l: "present" }]} />;
