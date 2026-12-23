import Link from "next/link";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { EmptyState } from "@/components/org/ui";
import { ink, initials } from "./people-shared";

export interface StaffQuery { q?: string; dept?: string; rank?: string; in?: string; page?: string }
const HREF = "/org/campus/faculty";
const PAGE = 48;
const url = (p: Record<string, string | undefined>) => `${HREF}?${new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1]))}`;

/** Designations are free text, so ranks are read from their words. Order matters: "Associate" and "Assistant" both contain "Professor". */
const RANK = `case when h.designation ilike '%assistant professor%' then 'assistant' when h.designation ilike '%associate professor%' then 'associate'
  when h.designation ilike '%professor%' or h.designation ilike '%head of department%' then 'professor' else 'other' end`;
const RANKS = [{ key: "professor", label: "Professors and HODs" }, { key: "associate", label: "Associate Professors" }, { key: "assistant", label: "Assistant Professors" }, { key: "other", label: "Other teaching posts" }];
const HOD = `(h.designation ilike '%head of department%' or h.designation ilike 'hod%')`;

export async function FacultyView({ collegeId, sp }: { collegeId: string; sp: StaffQuery }) {
  return sp.q || sp.dept || sp.rank || sp.in ? <Directory collegeId={collegeId} sp={sp} /> : <Home collegeId={collegeId} />;
}

function SearchBar({ q }: { q?: string }) {
  return (
    <form action={HREF} className="sd-search" role="search">
      <Search size={20} aria-hidden />
      <input type="search" name="q" defaultValue={q} aria-label="Search staff" placeholder="Search staff by name, employee number or designation" />
      <button type="submit">Search</button>
    </form>
  );
}

async function Home({ collegeId }: { collegeId: string }) {
  const [depts, students, ranks, offices] = await Promise.all([
    campusQueryParams<{ id: string; code: string; name: string; teaching: number; support: number; phd: number; years: string | null; hod: string | null; hod_id: string | null; faces: string[] }>(
      `select d.id, d.code, d.name,
              count(h.id) filter (where h.kind<>'non_teaching')::int teaching, count(h.id) filter (where h.kind='non_teaching')::int support,
              count(h.id) filter (where h.qualification ilike '%ph%d%')::int phd, round(avg(extract(year from age(h.joined_on))),1)::text years,
              (array_agg(u.full_name) filter (where ${HOD}))[1] hod, (array_agg(h.id) filter (where ${HOD}))[1] hod_id,
              (array_agg(u.full_name order by h.joined_on) filter (where h.kind<>'non_teaching' and not ${HOD}))[1:5] faces
         from acad.departments d join hr.staff h on h.department_id=d.id and h.status<>'resigned' join platform.users u on u.id=h.user_id
        where d.college_id=$1 group by d.id, d.code, d.name order by 4 desc, d.name`, [collegeId]),
    campusQueryParams<{ department_id: string; n: number }>("select p.department_id, count(*)::int n from sis.students s join acad.programs p on p.id=s.program_id where s.college_id=$1 and s.status='active' group by 1", [collegeId]),
    campusQueryParams<{ rank: string; n: number }>(`select ${RANK} rank, count(*)::int n from hr.staff h where h.college_id=$1 and h.kind<>'non_teaching' and h.status<>'resigned' group by 1`, [collegeId]),
    campusQueryParams<{ designation: string; n: number }>("select coalesce(designation,'Staff') designation, count(*)::int n from hr.staff h where college_id=$1 and kind='non_teaching' and status<>'resigned' group by 1 order by 2 desc", [collegeId]),
  ]);
  const teaching = ranks.reduce((a, r) => a + r.n, 0);
  const support = offices.reduce((a, r) => a + r.n, 0);
  const enrolled = students.reduce((a, r) => a + r.n, 0);
  const widest = Math.max(1, ...ranks.map((r) => r.n));
  return (
    <div className="flex flex-col gap-6">
      <SearchBar />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="sd-life sd-hostel">
          <h2>Students per teacher</h2>
          <p className="sd-big">{teaching ? Math.round(enrolled / teaching) : "—"}</p>
          <p>{enrolled.toLocaleString("en-IN")} students · {teaching} teaching staff</p>
          <Link href={url({ in: "teaching" })} className="sd-go">All teaching staff <ArrowRight size={16} aria-hidden /></Link>
        </div>
        <div className="fr-ladder">
          <h2 className="sd-h">Ranks</h2>
          {RANKS.map((r, i) => { const n = ranks.find((x) => x.rank === r.key)?.n ?? 0; return n === 0 ? null : (
            <Link key={r.key} href={url({ rank: r.key })}><span>{r.label}</span><i><b style={{ width: `${Math.max(3, (100 * n) / widest)}%`, background: ink(String(i)) }} /></i><strong>{n}</strong></Link>
          ); })}
        </div>
      </div>

      <h2 className="sd-h">Departments</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {depts.map((d) => { const s = students.find((x) => x.department_id === d.id)?.n ?? 0; return (
          <article key={d.id} className="fr-room" style={{ "--sd": ink(d.code) } as React.CSSProperties}>
            <header><span className="sd-code">{d.code}</span><h3>{d.name}</h3></header>
            {d.hod ? <Link href={`${HREF}/${d.hod_id}`} className="fr-hod"><span className="sd-avatar" aria-hidden style={{ background: ink(d.code) }}>{initials(d.hod)}</span><span><small>Head of department</small><b>{d.hod}</b></span></Link>
              : <p className="fr-hod fr-empty">No head of department recorded</p>}
            <dl>
              <div><dt>Teachers</dt><dd>{d.teaching}</dd></div>
              <div><dt>Per teacher</dt><dd>{d.teaching && s ? Math.round(s / d.teaching) : "—"}</dd></div>
              <div><dt>PhD</dt><dd>{d.phd}</dd></div>
              <div><dt>Avg. years</dt><dd>{d.years ?? "—"}</dd></div>
            </dl>
            <Link href={url({ dept: d.id })} className="fr-open">
              <span className="fr-faces" aria-hidden>{(d.faces ?? []).map((f, i) => <i key={i} style={{ background: ink(f) }}>{initials(f)}</i>)}</span>
              Meet all {d.teaching + d.support} <ArrowRight size={15} aria-hidden />
            </Link>
          </article>
        ); })}
      </div>

      {support > 0 && (
        <Link href={url({ in: "support" })} className="sd-life sd-bus">
          <h2>Office and support staff</h2><p className="sd-big">{support}</p>
          <span className="sd-tags">{offices.slice(0, 8).map((o) => <em key={o.designation}>{o.designation} · {o.n}</em>)}</span>
          <span className="sd-go">See office staff <ArrowRight size={16} aria-hidden /></span>
        </Link>
      )}
    </div>
  );
}

async function Directory({ collegeId, sp }: { collegeId: string; sp: StaffQuery }) {
  const params: unknown[] = [collegeId];
  const where = ["h.college_id=$1"];
  const add = (v: unknown, sql: (p: string) => string) => { params.push(v); where.push(sql(`$${params.length}`)); };
  const q = sp.q?.trim().slice(0, 80);
  if (q) add(`%${q}%`, (p) => `(u.full_name ilike ${p} or h.employee_no ilike ${p} or h.designation ilike ${p})`);
  else where.push("h.status<>'resigned'");
  if (sp.dept && /^[0-9a-f-]{36}$/i.test(sp.dept)) add(sp.dept, (p) => `h.department_id=${p}`);
  if (sp.in === "teaching" || sp.rank) where.push("h.kind<>'non_teaching'");
  if (sp.in === "support") where.push("h.kind='non_teaching'");
  if (sp.rank) add(sp.rank, (p) => `${RANK}=${p}`);
  const from = `from hr.staff h join platform.users u on u.id=h.user_id left join acad.departments d on d.id=h.department_id where ${where.join(" and ")}`;
  const page = Math.max(1, Math.min(10000, Math.floor(Number(sp.page) || 1)));
  const [rows, [{ total }], [dept]] = await Promise.all([
    campusQueryParams<{ id: string; full_name: string; employee_no: string; designation: string | null; qualification: string | null; code: string | null; status: string; joined: string | null; subjects: number; hod: boolean }>(
      `select h.id, u.full_name, h.employee_no, h.designation, h.qualification, d.code, h.status, to_char(h.joined_on,'YYYY') joined, ${HOD} hod,
              (select count(distinct o.course_id)::int from acad.offerings o where o.college_id=$1 and o.faculty_id=h.user_id) subjects
         ${from} order by ${HOD} desc nulls last, u.full_name, h.id limit ${PAGE} offset ${(page - 1) * PAGE}`, params),
    campusQueryParams<{ total: number }>(`select count(*)::int total ${from}`, params),
    sp.dept && /^[0-9a-f-]{36}$/i.test(sp.dept) ? campusQueryParams<{ name: string }>("select name from acad.departments where id=$2 and college_id=$1", [collegeId, sp.dept]) : Promise.resolve([] as { name: string }[]),
  ]);
  const title = q ? `Results for “${q}”` : dept?.name ?? RANKS.find((r) => r.key === sp.rank)?.label ?? (sp.in === "support" ? "Office and support staff" : "Teaching staff");
  const base = { q, dept: sp.dept, rank: sp.rank, in: sp.in };
  const last = Math.max(1, Math.ceil(total / PAGE));
  return (
    <div className="flex flex-col gap-4">
      <Link href={HREF} className="flex items-center gap-1.5 self-start font-semibold"><ArrowLeft size={16} aria-hidden /> All departments</Link>
      <SearchBar q={q} />
      <h2 className="sd-h">{title} <span className="text-[var(--m-muted)]">· {total}</span></h2>
      {rows.length === 0 ? <EmptyState title="No staff found" body="Check the spelling, or go back to all departments." /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {rows.map((r) => (
            <Link key={r.id} href={`${HREF}/${r.id}`} className="fr-badge" style={{ "--sd": ink(r.code ?? "office") } as React.CSSProperties}>
              <span className="fr-band"><i aria-hidden />{r.code ?? "OFFICE"}{r.hod && <em>HOD</em>}</span>
              <span className="fr-face" aria-hidden>{initials(r.full_name)}</span>
              <b>{r.full_name}</b>
              <small>{r.designation ?? "Staff"}</small>
              <small>{r.qualification ?? "—"}</small>
              <span className="fr-foot"><span>{r.employee_no}</span><span>{r.subjects ? `${r.subjects} subject${r.subjects === 1 ? "" : "s"}` : r.joined ? `Since ${r.joined}` : ""}</span></span>
              {r.status !== "active" && <span className="fr-status">{r.status.replace(/_/g, " ")}</span>}
            </Link>
          ))}
        </div>
      )}
      {last > 1 && <nav aria-label="Pages" className="flex items-center justify-between">{page > 1 ? <Link className="sd-chip" href={url({ ...base, page: String(page - 1) })}>← Previous</Link> : <span />}<span className="text-[13px] text-[var(--m-muted)]">Page {page} of {last}</span>{page < last ? <Link className="sd-chip" href={url({ ...base, page: String(page + 1) })}>Next →</Link> : <span />}</nav>}
    </div>
  );
}
