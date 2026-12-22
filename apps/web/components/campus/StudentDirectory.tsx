import Link from "next/link";
import { ArrowRight, ArrowLeft, BedDouble, Bus, Search } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { EmptyState } from "@/components/org/ui";

export interface StudentQuery { q?: string; dept?: string; in?: string; prog?: string; year?: string; block?: string; route?: string; page?: string }

const HREF = "/org/campus/students";
const PAGE = 48;
const INKS = ["#4361ee", "#ff5701", "#0f9d8a", "#8a6cff", "#d6336c", "#b7791f", "#2b7fc4", "#3f8f4a", "#7a5230"];
/** Year of study from the joining year, against the latest academic year. */
const YEAR = `greatest(1, least(p.duration_years, substr((select max(label) from acad.academic_years where college_id=s.college_id),1,4)::int - substr(y.label,1,4)::int + 1))`;
const FROM = `from sis.students s join acad.programs p on p.id=s.program_id join acad.academic_years y on y.id=s.academic_year_id
  left join acad.departments d on d.id=p.department_id left join campus.student_services v on v.student_id=s.id`;
const n = (x: number) => x.toLocaleString("en-IN");
const href = (params: Record<string, string | undefined>) => `${HREF}?${new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1]))}`;

function SearchBar({ q, keep }: { q?: string; keep: Record<string, string | undefined> }) {
  return (
    <form action={HREF} className="sd-search" role="search">
      <Search size={20} aria-hidden />
      {Object.entries(keep).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <input type="search" name="q" defaultValue={q} aria-label="Search students" placeholder="Search by name, roll number, admission number or email" />
      <button type="submit">Search</button>
    </form>
  );
}

export async function StudentDirectory({ collegeId, sp }: { collegeId: string; sp: StudentQuery }) {
  const residence = sp.in === "hostel" || sp.in === "bus" ? sp.in : undefined;
  return sp.q || sp.dept || residence || sp.in === "all" ? <StudentList collegeId={collegeId} sp={{ ...sp, in: residence ?? sp.in }} /> : <Home collegeId={collegeId} />;
}

async function Home({ collegeId }: { collegeId: string }) {
  const [rows, [live]] = await Promise.all([
    campusQueryParams<{ code: string; name: string; year: number; programmes: string; students: number }>(
      `select coalesce(d.code,'OTHER') code, coalesce(d.name,'No department') name, ${YEAR} as year, string_agg(distinct p.code, ' · ' order by p.code) programmes, count(*)::int students
         ${FROM} where s.college_id=$1 and s.status='active' group by 1,2,3 order by 1,3`, [collegeId]),
    campusQueryParams<{ total: number; hostel: number; bus: number; blocks: number; routes: number }>(
      `select count(*)::int total, count(*) filter (where v.residence='hostel')::int hostel, count(*) filter (where v.transport='college_bus')::int bus,
              count(distinct v.hostel_block) filter (where v.residence='hostel')::int blocks, count(distinct v.bus_route) filter (where v.transport='college_bus')::int routes
         from sis.students s left join campus.student_services v on v.student_id=s.id where s.college_id=$1 and s.status='active'`, [collegeId]),
  ]);
  const depts = [...new Set(rows.map((r) => r.code))].map((code) => {
    const mine = rows.filter((r) => r.code === code);
    return { code, name: mine[0].name, programmes: [...new Set(mine.flatMap((r) => r.programmes.split(" · ")))], total: mine.reduce((a, r) => a + r.students, 0), years: mine };
  }).sort((a, b) => b.total - a.total);
  const share = (x: number) => (live.total ? Math.round((100 * x) / live.total) : 0);
  return (
    <div className="flex flex-col gap-6">
      <SearchBar keep={{}} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Link href={href({ in: "hostel" })} className="sd-life sd-hostel">
          <BedDouble size={26} aria-hidden /><h2>Hostel</h2>
          <p className="sd-big">{n(live.hostel)}</p><p>students in {live.blocks} blocks · {share(live.hostel)}% of the college</p>
          <span className="sd-go">See hostel students <ArrowRight size={16} aria-hidden /></span>
        </Link>
        <Link href={href({ in: "bus" })} className="sd-life sd-bus">
          <Bus size={26} aria-hidden /><h2>College bus</h2>
          <p className="sd-big">{n(live.bus)}</p><p>students on {live.routes} routes · {share(live.bus)}% of the college</p>
          <span className="sd-go">See bus students <ArrowRight size={16} aria-hidden /></span>
          <i aria-hidden className="sd-road"><b /><b /><b /><b /><b /></i>
        </Link>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="sd-h">Departments</h2>
        <Link href={href({ in: "all" })} className="font-semibold underline underline-offset-4">All {n(live.total)} students</Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {depts.map((d, i) => (
          <Link key={d.code} href={href({ dept: d.code })} className="sd-dept" style={{ "--sd": INKS[i % INKS.length] } as React.CSSProperties}>
            <div className="flex items-start justify-between gap-3"><span className="sd-code">{d.code}</span><span className="sd-count">{n(d.total)}<small>students</small></span></div>
            <h3>{d.name}</h3>
            <p className="sd-progs">{d.programmes.join(" · ")}</p>
            <div className="sd-years" role="img" aria-label={d.years.map((y) => `Year ${y.year}: ${y.students}`).join(", ")}>{d.years.map((y) => <span key={y.year} style={{ flexGrow: y.students }} />)}</div>
            <ul>{d.years.map((y) => <li key={y.year}>Y{y.year} <b>{n(y.students)}</b></li>)}</ul>
          </Link>
        ))}
      </div>
    </div>
  );
}

async function StudentList({ collegeId, sp }: { collegeId: string; sp: StudentQuery }) {
  const params: unknown[] = [collegeId];
  const where = ["s.college_id=$1"];
  const add = (value: unknown, sql: (p: string) => string) => { params.push(value); where.push(sql(`$${params.length}`)); };
  const q = sp.q?.trim().slice(0, 80);
  // a search looks across everyone ever enrolled; browsing shows current students
  if (q) add(`%${q}%`, (p) => `(s.full_name ilike ${p} or s.roll_no ilike ${p} or s.admission_no ilike ${p} or s.email ilike ${p})`);
  else where.push("s.status='active'");
  if (sp.dept) add(sp.dept, (p) => `coalesce(d.code,'OTHER')=${p}`);
  if (sp.in === "hostel") where.push("v.residence='hostel'");
  if (sp.in === "bus") where.push("v.transport='college_bus'");
  const scope = `${FROM} where ${where.join(" and ")}`;
  const scopeParams = [...params];
  const chipSql = sp.in === "hostel" ? "v.hostel_block" : sp.in === "bus" ? "v.bus_route" : sp.dept ? "p.code" : null;
  const chipKey = sp.in === "hostel" ? "block" : sp.in === "bus" ? "route" : "prog";
  const chosen = sp[chipKey];
  if (chipSql && chosen) add(chosen, (p) => `${chipSql}=${p}`);
  const year = Number(sp.year) >= 1 && Number(sp.year) <= 6 ? Number(sp.year) : undefined;
  if (year) add(year, (p) => `${YEAR}=${p}`);
  const full = `${FROM} where ${where.join(" and ")}`;
  const page = Math.max(1, Math.min(10000, Math.floor(Number(sp.page) || 1)));

  const [rows, [{ total }], chips] = await Promise.all([
    campusQueryParams<{ id: string; full_name: string; admission_no: string; roll_no: string | null; status: string; program: string; year: number; residence: string | null; hostel_block: string | null; room_no: string | null; transport: string | null; bus_route: string | null; bus_stop: string | null }>(
      `select s.id, s.full_name, s.admission_no, s.roll_no, s.status, p.name program, ${YEAR} as year, v.residence, v.hostel_block, v.room_no, v.transport, v.bus_route, v.bus_stop
         ${full} order by s.full_name, s.admission_no limit ${PAGE} offset ${(page - 1) * PAGE}`, params),
    campusQueryParams<{ total: number }>(`select count(*)::int total ${full}`, params),
    chipSql ? campusQueryParams<{ k: string; c: number }>(`select ${chipSql} k, count(*)::int c ${scope} and ${chipSql} is not null group by 1 order by 1`, scopeParams) : Promise.resolve([]),
  ]);
  const base = { q, dept: sp.dept, in: sp.in, block: sp.block, route: sp.route, prog: sp.prog, year: year ? String(year) : undefined };
  const title = q ? `Results for “${q}”` : sp.in === "hostel" ? "Hostel students" : sp.in === "bus" ? "Bus students" : sp.dept ? `${sp.dept} students` : "All students";
  const last = Math.max(1, Math.ceil(total / PAGE));
  return (
    <div className="flex flex-col gap-4">
      <Link href={HREF} className="flex items-center gap-1.5 self-start font-semibold"><ArrowLeft size={16} aria-hidden /> All departments</Link>
      <SearchBar q={q} keep={{ dept: sp.dept, in: sp.in }} />
      <h2 className="sd-h">{title} <span className="text-[var(--m-muted)]">· {n(total)}</span></h2>
      {chips.length > 1 && (
        <nav aria-label="Narrow the list" className="flex flex-wrap gap-2">
          <Link href={href({ ...base, [chipKey]: undefined })} className={chosen ? "sd-chip" : "sd-chip on"}>All</Link>
          {chips.map((c) => <Link key={c.k} href={href({ ...base, [chipKey]: c.k })} className={chosen === c.k ? "sd-chip on" : "sd-chip"}>{c.k} <small>{n(c.c)}</small></Link>)}
        </nav>
      )}
      <nav aria-label="Year of study" className="flex flex-wrap gap-2">
        {[undefined, 1, 2, 3, 4].map((y) => <Link key={y ?? 0} href={href({ ...base, year: y ? String(y) : undefined })} className={year === y ? "sd-chip on" : "sd-chip"}>{y ? `Year ${y}` : "All years"}</Link>)}
      </nav>
      {rows.length === 0 ? <EmptyState title="No students found" body="Check the spelling, or clear a filter." /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <Link key={r.id} href={`${HREF}/${r.id}`} className="sd-person">
              <span className="sd-avatar" aria-hidden style={{ background: INKS[r.full_name.charCodeAt(0) % INKS.length] }}>{r.full_name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
              <span className="min-w-0">
                <b>{r.full_name}</b>
                <small>{r.roll_no ?? r.admission_no} · {r.program} · Year {r.year}</small>
                <span className="sd-tags">
                  {r.status !== "active" && <em>{r.status}</em>}
                  {r.residence === "hostel" && <em><BedDouble size={12} aria-hidden /> {[r.hostel_block, r.room_no].filter(Boolean).join(" · ") || "Hostel"}</em>}
                  {r.transport === "college_bus" && <em><Bus size={12} aria-hidden /> {[r.bus_route, r.bus_stop].filter(Boolean).join(" · ") || "Bus"}</em>}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
      {last > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
          {page > 1 ? <Link className="sd-chip" href={href({ ...base, page: String(page - 1) })}>← Previous</Link> : <span />}
          <span className="text-[13px] text-[var(--m-muted)]">Page {page} of {n(last)}</span>
          {page < last ? <Link className="sd-chip" href={href({ ...base, page: String(page + 1) })}>Next →</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
