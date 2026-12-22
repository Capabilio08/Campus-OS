import Link from "next/link";
import { Search } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { ink, initials } from "./people-shared";
import { Banner, Pills } from "./AcademicsScreens";
import "./academics.css";
import "./attendance.css";
import "./results.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
export interface ResultParams { prog?: string; sem?: string; q?: string; status?: string }
const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
const semOf = (v?: string) => (Number(v) >= 1 && Number(v) <= 8 ? Number(v) : null);
const go = (v: string, extra: Record<string, string | number | null | undefined> = {}) => `/org/campus/results?v=${v}${Object.entries(extra).filter(([, x]) => x !== null && x !== undefined && x !== "").map(([k, x]) => `&${k}=${encodeURIComponent(String(x))}`).join("")}`;
const grade = (g: number) => (g >= 9 ? "o" : g >= 8 ? "a" : g >= 7 ? "b" : g >= 6 ? "c" : "d");
const RESULT: Record<string, string> = { pass: "Passed", pass_with_backlog: "Passed with backlog", fail: "Failed" };

interface Filters { prog: string | null; sem: number | null }
async function programmes(collegeId: string) { return q<{ id: string; name: string }>("select p.id, p.name from acad.programs p where p.college_id=$1 order by p.name", [collegeId]); }
const scope = "($2::uuid is null or s.program_id=$2) and ($3::int is null or r.semester=$3)";

function Filter({ view, progs, f, extra }: { view: string; progs: { id: string; name: string }[]; f: Filters; extra?: React.ReactNode }) {
  return (
    <form className="at-filter"><input type="hidden" name="v" value={view} />
      <select name="prog" defaultValue={f.prog ?? ""} aria-label="Programme"><option value="">All programmes</option>{progs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <select name="sem" defaultValue={f.sem ?? ""} aria-label="Semester"><option value="">All semesters</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>Semester {s}</option>)}</select>
      {extra}<button type="submit" className="o-btn">Apply</button>{(f.prog || f.sem) && <Link href={go(view)} className="o-btn o-btn-ghost">Clear</Link>}</form>
  );
}

function Podium({ rows }: { rows: { id: string; name: string; program: string | null; semester: number; sgpa: number }[] }) {
  const order = [rows[1], rows[0], rows[2]].filter(Boolean);
  return (
    <div className="rs-podium">{order.map((r) => { const rank = rows.indexOf(r) + 1; return (
      <Link key={r.id + r.semester} href={`/org/campus/students/${r.id}`} className="rs-step" data-rank={rank}>
        <i style={{ background: ink(r.name) }} aria-hidden>{initials(r.name)}</i><b>{r.name}</b><small>{r.program ?? "—"} · Sem {r.semester}</small><em>{r.sgpa.toFixed(2)}</em><span className="rs-block"><u>{rank}</u></span></Link>); })}</div>
  );
}

export async function ResultsView({ collegeId, view, sp }: { collegeId: string; view: string; sp: ResultParams }) {
  const f: Filters = { prog: uuid(sp.prog), sem: semOf(sp.sem) };
  const progs = await programmes(collegeId);
  const base = [collegeId, f.prog, f.sem];

  if (view === "semester") {
    const text = (sp.q ?? "").trim().slice(0, 60), res = ["pass", "pass_with_backlog", "fail"].includes(sp.status ?? "") ? sp.status! : "";
    const [rows, [t]] = await Promise.all([
      q<{ id: string; roll: string | null; name: string; program: string | null; semester: number; sgpa: number; earned: number; reg: number; result: string }>(
        `select s.id, coalesce(s.roll_no, s.admission_no) roll, s.full_name name, p.name program, r.semester, r.sgpa::float8 sgpa, r.credits_earned::float8 earned, r.credits_registered::float8 reg, r.result
           from exam.semester_results r join sis.students s on s.id=r.student_id left join acad.programs p on p.id=s.program_id
          where r.college_id=$1 and ${scope} and ($4='' or r.result=$4) and ($5='' or s.full_name ilike '%'||$5||'%' or s.roll_no ilike '%'||$5||'%' or s.admission_no ilike '%'||$5||'%') order by r.sgpa desc, s.full_name limit 60`, [...base, res, text]),
      q<{ n: number; pass: number; backlog: number; fail: number; avg: number | null }>(`select count(*)::int n, count(*) filter (where r.result='pass')::int pass, count(*) filter (where r.result='pass_with_backlog')::int backlog, count(*) filter (where r.result='fail')::int fail, round(avg(r.sgpa),2)::float8 avg from exam.semester_results r join sis.students s on s.id=r.student_id where r.college_id=$1 and ${scope}`, base),
    ]);
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Semester results" hint="Every student's result for a semester, best SGPA first." stats={[{ n: t.n.toLocaleString("en-IN"), l: "results" }, { n: t.avg ?? "—", l: "average SGPA" }, { n: t.n ? `${Math.round((1000 * (t.pass + t.backlog)) / t.n) / 10}%` : "—", l: "passed" }]} />
        <div className="at-bands">{[["", "All results", t.n, "all"], ["pass", "Passed", t.pass, "good"], ["pass_with_backlog", "Passed with backlog", t.backlog, "warn"], ["fail", "Failed", t.fail, "bad"]].map(([k, l, n, tn]) => <Link key={k as string} href={go("semester", { prog: f.prog, sem: f.sem, q: text, status: k as string })} data-tone={tn} data-on={res === k}><b>{(n as number).toLocaleString("en-IN")}</b><small>{l}</small></Link>)}</div>
        <Filter view="semester" progs={progs} f={f} extra={<label className="grow at-search"><Search size={16} aria-hidden /><input name="q" defaultValue={text} placeholder="Name, roll or admission number" aria-label="Search students" /></label>} />
        {rows.length === 0 ? <div className="al-empty"><b>No result matches</b><p>Change the filters.</p></div> : <ul className="rs-list">{rows.map((r) => (
          <li key={r.id + r.semester}><Link href={`/org/campus/students/${r.id}`} className="at-who"><i style={{ background: ink(r.name) }} aria-hidden>{initials(r.name)}</i><span><b>{r.name}</b><small>{r.roll ?? "—"} · {r.program ?? "No programme"}</small></span></Link>
            <span className="rs-sem">Sem {r.semester}</span><span className="rs-sg" data-g={grade(r.sgpa)}><b>{r.sgpa.toFixed(2)}</b><i style={{ width: `${r.sgpa * 10}%` }} /></span><span className="rs-cr">{r.earned}/{r.reg} credits</span><span className="rs-res" data-r={r.result}>{RESULT[r.result] ?? r.result}</span></li>))}</ul>}
        {rows.length === 60 && <p className="at-note">Showing the top 60. Filter or search to see others.</p>}
      </div>
    );
  }

  if (view === "toppers") {
    const rows = await q<{ id: string; name: string; program: string | null; semester: number; sgpa: number }>(
      `select s.id, s.full_name name, p.name program, r.semester, r.sgpa::float8 sgpa from exam.semester_results r join sis.students s on s.id=r.student_id left join acad.programs p on p.id=s.program_id
        where r.college_id=$1 and ${scope} order by r.sgpa desc, s.full_name limit 30`, base);
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Toppers" hint="The highest SGPAs, for the programme and semester you pick." stats={[{ n: rows[0]?.sgpa.toFixed(2) ?? "—", l: "highest SGPA" }]} />
        <Filter view="toppers" progs={progs} f={f} />
        {rows.length === 0 ? <div className="al-empty"><b>No results yet</b><p>Toppers appear once results are published.</p></div> : (
          <><Podium rows={rows} />
            <ol className="rs-rank">{rows.slice(3).map((r, i) => <li key={r.id + r.semester}><b>{i + 4}</b><Link href={`/org/campus/students/${r.id}`}><span style={{ background: ink(r.name) }} aria-hidden>{initials(r.name)}</span>{r.name}<small>{r.program ?? "—"} · Sem {r.semester}</small></Link><em>{r.sgpa.toFixed(2)}</em></li>)}</ol></>)}
      </div>
    );
  }

  if (view === "backlogs") {
    const text = (sp.q ?? "").trim().slice(0, 60);
    const [rows, [t], hard] = await Promise.all([
      q<{ id: string; roll: string | null; name: string; program: string | null; n: number; codes: string[] }>(
        `select s.id, coalesce(s.roll_no, s.admission_no) roll, s.full_name name, p.name program, count(*)::int n, array_agg(co.code order by co.code) codes
           from exam.course_results r join sis.students s on s.id=r.student_id join acad.courses co on co.id=r.course_id left join acad.programs p on p.id=s.program_id
          where r.college_id=$1 and ${scope} and r.status in ('fail','absent') and ($4='' or s.full_name ilike '%'||$4||'%' or s.roll_no ilike '%'||$4||'%') group by s.id, p.name order by count(*) desc, s.full_name limit 60`, [...base, text]),
      q<{ students: number; subjects: number; absent: number }>(`select count(distinct r.student_id)::int students, count(*)::int subjects, count(*) filter (where r.status='absent')::int absent from exam.course_results r join sis.students s on s.id=r.student_id where r.college_id=$1 and ${scope} and r.status in ('fail','absent')`, base),
      q<{ code: string; title: string; failed: number; total: number }>(`select co.code, co.title, count(*) filter (where r.status in ('fail','absent'))::int failed, count(*)::int total from exam.course_results r join sis.students s on s.id=r.student_id join acad.courses co on co.id=r.course_id where r.college_id=$1 and ${scope} and r.status in ('pass','fail','absent') group by co.id having count(*) filter (where r.status in ('fail','absent')) > 0 order by count(*) filter (where r.status in ('fail','absent')) desc, co.code limit 6`, base),
    ]);
    return (
      <div className="flex flex-col gap-5">
        <Banner title="Backlogs" hint="Students with failed or missed subjects, and the subjects that trip up the most people." stats={[{ n: t.students, l: "students with backlogs" }, { n: t.subjects, l: "failed subjects" }, { n: t.absent, l: "of them absent" }]} />
        <Filter view="backlogs" progs={progs} f={f} extra={<label className="grow at-search"><Search size={16} aria-hidden /><input name="q" defaultValue={text} placeholder="Name or roll number" aria-label="Search students" /></label>} />
        <div className="at-two">
          <section className="at-panel"><div className="at-head"><h2>Students</h2><small>most backlogs first</small></div>
            {rows.length === 0 ? <p className="at-note">No student has a failed or missed subject here.</p> : <ul className="rs-bl">{rows.map((r) => (
              <li key={r.id}><Link href={`/org/campus/students/${r.id}`} className="at-who"><i style={{ background: ink(r.name) }} aria-hidden>{initials(r.name)}</i><span><b>{r.name}</b><small>{r.roll ?? "—"} · {r.program ?? "—"}</small></span></Link>
                <span className="rs-codes">{r.codes.slice(0, 4).map((c, i) => <em key={i}>{c}</em>)}{r.codes.length > 4 && <em>+{r.codes.length - 4}</em>}</span><span className="rs-n" data-hi={r.n >= 3}>{r.n}</span></li>))}</ul>}</section>
          <section className="at-panel"><div className="at-head"><h2>Hardest subjects</h2><small>share failing or absent</small></div>
            {hard.length === 0 ? <p className="at-note">Nothing yet.</p> : hard.map((h) => { const p = Math.round((100 * h.failed) / h.total); return <div key={h.code} className="at-dept wide"><span>{h.code}<small>{h.title}</small></span><div className="at-track"><i data-tone={p >= 20 ? "bad" : "mid"} style={{ width: `${Math.max(3, p)}%` }} /></div><b>{p}%</b></div>; })}</section>
        </div>
      </div>
    );
  }

  // overview
  const [[k], bands, sems, league, hard, top] = await Promise.all([
    q<{ students: number; avg: number | null; pass: number; total: number; failed: number }>(`select count(distinct r.student_id)::int students, round(avg(r.sgpa),2)::float8 avg, count(*) filter (where r.result in ('pass','pass_with_backlog'))::int pass, count(*)::int total, (select count(*)::int from exam.course_results c join sis.students s2 on s2.id=c.student_id where c.college_id=$1 and c.status='fail' and ($2::uuid is null or s2.program_id=$2) and ($3::int is null or c.semester=$3)) failed from exam.semester_results r join sis.students s on s.id=r.student_id where r.college_id=$1 and ${scope}`, base),
    q<{ b: number; n: number }>(`select least(floor(r.sgpa), 9)::int b, count(*)::int n from exam.semester_results r join sis.students s on s.id=r.student_id where r.college_id=$1 and ${scope} group by 1 order by 1`, base),
    q<{ semester: number; avg: number; pass: number }>(`select r.semester, round(avg(r.sgpa),2)::float8 avg, round(100.0*count(*) filter (where r.result in ('pass','pass_with_backlog'))/count(*),1)::float8 pass from exam.semester_results r join sis.students s on s.id=r.student_id where r.college_id=$1 and ($2::uuid is null or s.program_id=$2) group by 1 order by 1`, [collegeId, f.prog]),
    q<{ id: string; name: string; avg: number; pass: number; n: number }>(`select p.id, p.name, round(avg(r.sgpa),2)::float8 avg, round(100.0*count(*) filter (where r.result in ('pass','pass_with_backlog'))/count(*),1)::float8 pass, count(*)::int n from exam.semester_results r join sis.students s on s.id=r.student_id join acad.programs p on p.id=s.program_id where r.college_id=$1 and ($2::uuid is null or p.id=$2) and ($3::int is null or r.semester=$3) group by p.id, p.name order by avg(r.sgpa) desc`, base),
    q<{ code: string; title: string; failed: number; total: number }>(`select co.code, co.title, count(*) filter (where r.status in ('fail','absent'))::int failed, count(*)::int total from exam.course_results r join sis.students s on s.id=r.student_id join acad.courses co on co.id=r.course_id where r.college_id=$1 and ${scope} and r.status in ('pass','fail','absent') group by co.id having count(*) filter (where r.status in ('fail','absent')) > 0 order by count(*) filter (where r.status in ('fail','absent'))::float / count(*) desc, co.code limit 5`, base),
    q<{ id: string; name: string; program: string | null; semester: number; sgpa: number }>(`select s.id, s.full_name name, p.name program, r.semester, r.sgpa::float8 sgpa from exam.semester_results r join sis.students s on s.id=r.student_id left join acad.programs p on p.id=s.program_id where r.college_id=$1 and ${scope} order by r.sgpa desc, s.full_name limit 3`, base),
  ]);
  const rate = k.total ? Math.round((1000 * k.pass) / k.total) / 10 : null;
  const peak = Math.max(1, ...bands.map((b) => b.n));
  return (
    <div className="flex flex-col gap-5">
      <section className="at-hero">
        <div className="at-ring" data-tone={rate == null ? "none" : rate >= 90 ? "good" : rate >= 80 ? "mid" : "bad"} style={{ width: 150, height: 150, background: `conic-gradient(var(--rc) ${(rate ?? 0) * 3.6}deg, #eee9df 0)` }}><div><b>{rate == null ? "—" : `${rate}%`}</b><small>passed</small></div></div>
        <div className="at-hbody"><small>Results</small><h2>{k.students.toLocaleString("en-IN")} students, average SGPA {k.avg ?? "—"}</h2><p>{f.prog ? progs.find((p) => p.id === f.prog)?.name : "All programmes"} · {f.sem ? `Semester ${f.sem}` : "all semesters"}</p>
          <div className="at-hk"><div><b>{k.total.toLocaleString("en-IN")}</b><small>semester results</small></div><Link href={go("backlogs", { prog: f.prog, sem: f.sem })} data-tone="bad"><b>{k.failed}</b><small>failed subjects</small></Link></div></div>
      </section>
      <Filter view="overview" progs={progs} f={f} />
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>How SGPAs are spread</h2><small>students per band</small></div>
          <div className="rs-hist">{bands.map((b) => <div key={b.b} title={`${b.n} results`}><em>{b.n.toLocaleString("en-IN")}</em><i data-g={grade(b.b + 0.5)} style={{ height: `${Math.max(4, (100 * b.n) / peak)}%` }} /><small>{b.b}{b.b === 9 ? "+" : `–${b.b + 1}`}</small></div>)}</div></section>
        <section className="at-panel"><div className="at-head"><h2>Semester by semester</h2><small>average SGPA, pass rate</small></div>
          {sems.map((s) => <Link key={s.semester} href={go("overview", { prog: f.prog, sem: s.semester })} className="at-dept"><span>Semester {s.semester}</span><div className="at-track"><i data-tone="good" style={{ width: `${s.avg * 10}%` }} /></div><b>{s.avg}</b></Link>)}</section>
      </div>
      {top.length > 0 && <section className="at-panel"><div className="at-head"><h2>Top of the class</h2><Link href={go("toppers", { prog: f.prog, sem: f.sem })}>All toppers</Link></div><Podium rows={top} /></section>}
      <div className="at-two">
        <section className="at-panel"><div className="at-head"><h2>Programmes</h2><small>average SGPA</small></div>
          {league.slice(0, 8).map((p) => <Link key={p.id} href={go("semester", { prog: p.id, sem: f.sem })} className="at-dept wide"><span>{p.name}<small>{p.pass}% passed · {p.n.toLocaleString("en-IN")} results</small></span><div className="at-track"><i data-tone={p.avg >= 7.5 ? "good" : p.avg >= 6.5 ? "mid" : "bad"} style={{ width: `${p.avg * 10}%` }} /></div><b>{p.avg}</b></Link>)}</section>
        <section className="at-panel"><div className="at-head"><h2>Hardest subjects</h2><Link href={go("backlogs", { prog: f.prog, sem: f.sem })}>Backlogs</Link></div>
          {hard.length === 0 ? <p className="at-note">No subject has failures.</p> : hard.map((h) => { const p = Math.round((100 * h.failed) / h.total); return <div key={h.code} className="at-dept wide"><span>{h.code}<small>{h.title}</small></span><div className="at-track"><i data-tone={p >= 20 ? "bad" : "mid"} style={{ width: `${Math.max(3, p)}%` }} /></div><b>{p}%</b></div>; })}</section>
      </div>
    </div>
  );
}

export { Pills };
