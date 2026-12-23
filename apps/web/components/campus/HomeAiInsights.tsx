import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Pill } from "@/components/org/ui";
import { tintStyle } from "./Cards";

const NLQ_EXAMPLES = [
  "show attendance below 75% in CSE",
  "show high dropout risk",
  "show selected students",
  "overdue library books",
  "open hostel complaints",
  "top sgpa",
];

/** Embedded directly on the Campus OS Home dashboard: plain-English query bar + live dropout-risk & placement readiness watchlist. */
export async function HomeAiInsights({
  collegeId,
  query,
}: {
  collegeId: string;
  query?: string;
}) {
  const trimmed = (query ?? "").trim();
  const low = trimmed.toLowerCase();

  let heading = "";
  let queryCards: {
    id: string;
    title: string;
    sub: string;
    metric: string;
    tone: "ok" | "warn" | "bad" | "info";
    href: string;
  }[] = [];

  if (trimmed) {
    if (low.includes("attendance")) {
      const m = low.match(/(\d{2})\s*%/);
      const threshold = m ? Math.max(1, Math.min(100, Number(m[1]))) : 75;
      const depts = await campusQueryParams<{ id: string; code: string; name: string }>(
        "select id, code, name from acad.departments where college_id=$1",
        [collegeId]
      );
      const hit = depts.find(
        (x) => low.includes(x.code.toLowerCase()) || low.includes(x.name.toLowerCase())
      );
      const rows = await campusQueryParams<{
        id: string;
        full_name: string;
        roll_no: string | null;
        prog: string;
        pct: string;
      }>(
        `select s.id, s.full_name, s.roll_no, p.name prog,
                round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1)::text pct
           from att.course_attendance a
           join sis.students s on s.id=a.student_id
           join acad.programs p on p.id=s.program_id
          where a.college_id=$1 and ($2::uuid is null or p.department_id=$2)
          group by s.id, s.full_name, s.roll_no, p.name
          having 100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0) < $3
          order by pct asc limit 12`,
        [collegeId, hit?.id ?? null, threshold]
      );
      heading = `Attendance below ${threshold}%${hit ? ` in ${hit.code}` : ""} (${rows.length} shown)`;
      queryCards = rows.map((r) => ({
        id: r.id,
        title: r.full_name,
        sub: `${r.roll_no ?? "No roll no."} · ${r.prog}`,
        metric: `${r.pct}%`,
        tone: Number(r.pct) < 65 ? "bad" : "warn",
        href: `/org/campus/students/${r.id}?tab=attendance`,
      }));
    } else if (low.includes("dropout") || low.includes("risk")) {
      const rows = await campusQueryParams<{
        id: string;
        full_name: string;
        roll_no: string | null;
        att: string;
        sgpa: string | null;
        backlogs: string;
      }>(
        `select s.id, s.full_name, s.roll_no,
                coalesce((select round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1) from att.course_attendance a where a.student_id=s.id),100)::text att,
                (select round(avg(r.sgpa),2)::text from exam.semester_results r where r.student_id=s.id) sgpa,
                (select count(*) from exam.course_results c where c.student_id=s.id and c.status='fail')::text backlogs
           from sis.students s where s.college_id=$1 and s.status='active' limit 400`,
        [collegeId]
      );
      const flagged = rows
        .filter((r) => Number(r.att) < 75 || Number(r.backlogs) >= 2 || (r.sgpa !== null && Number(r.sgpa) < 6))
        .slice(0, 12);
      heading = `Students flagged for dropout risk (${flagged.length} shown)`;
      queryCards = flagged.map((r) => ({
        id: r.id,
        title: r.full_name,
        sub: `${r.roll_no ?? "No roll no."} · Att ${r.att}% · SGPA ${r.sgpa ?? "—"} · ${r.backlogs} backlogs`,
        metric: Number(r.att) < 65 || Number(r.backlogs) >= 3 ? "High risk" : "Watch",
        tone: Number(r.att) < 65 || Number(r.backlogs) >= 3 ? "bad" : "warn",
        href: `/org/campus/students/${r.id}`,
      }));
    } else if (low.includes("select") || low.includes("placed") || low.includes("offer")) {
      const rows = await campusQueryParams<{
        id: string;
        full_name: string;
        company: string;
        role: string;
        ctc_lpa: string | null;
      }>(
        `select s.id, s.full_name, co.name company, d.role, d.ctc_lpa::text
           from placement.applications a
           join sis.students s on s.id=a.student_id
           join placement.drives d on d.id=a.drive_id
           join placement.companies co on co.id=d.company_id
          where a.college_id=$1 and a.status='offered'
          order by d.ctc_lpa desc nulls last limit 12`,
        [collegeId]
      );
      heading = `Selected candidates (${rows.length} shown)`;
      queryCards = rows.map((r, i) => ({
        id: r.id + i,
        title: r.full_name,
        sub: `${r.company} · ${r.role}`,
        metric: r.ctc_lpa ? `₹${Number(r.ctc_lpa).toFixed(1)}L` : "Placed",
        tone: "ok",
        href: `/org/campus/students/${r.id}?tab=placements`,
      }));
    } else if (low.includes("overdue") || low.includes("library") || low.includes("book")) {
      const rows = await campusQueryParams<{
        id: string;
        title: string;
        full_name: string | null;
        days: string;
      }>(
        `select i.id, b.title, coalesce(s.full_name,u.full_name) full_name, (current_date - i.due_on)::text days
           from library.issues i
           join library.books b on b.id=i.book_id
           left join sis.students s on s.id=i.student_id
           left join hr.staff h on h.id=i.staff_id
           left join platform.users u on u.id=h.user_id
          where i.college_id=$1 and i.returned_on is null and i.due_on < current_date
          order by i.due_on limit 12`,
        [collegeId]
      );
      heading = `Overdue library books (${rows.length} shown)`;
      queryCards = rows.map((r) => ({
        id: r.id,
        title: r.title,
        sub: `Borrower: ${r.full_name ?? "—"}`,
        metric: `${r.days}d late`,
        tone: "bad",
        href: "/org/campus/library?v=overdue",
      }));
    } else if (low.includes("hostel") || low.includes("complaint")) {
      const rows = await campusQueryParams<{
        id: string;
        full_name: string;
        category: string;
        body: string;
      }>(
        `select h.id, s.full_name, h.category, h.body
           from hostel.complaints h join sis.students s on s.id=h.student_id
          where h.college_id=$1 and h.status<>'resolved'
          order by h.created_at desc limit 12`,
        [collegeId]
      );
      heading = `Open hostel complaints (${rows.length} shown)`;
      queryCards = rows.map((r) => ({
        id: r.id,
        title: r.full_name,
        sub: `${r.category}: ${r.body.slice(0, 70)}`,
        metric: "Open",
        tone: "warn",
        href: "/org/campus/hostel?v=complaints",
      }));
    } else {
      const rows = await campusQueryParams<{
        id: string;
        full_name: string;
        prog: string;
        sgpa: string;
      }>(
        `select s.id, s.full_name, p.name prog, r.sgpa::text
           from exam.semester_results r
           join sis.students s on s.id=r.student_id
           join acad.programs p on p.id=s.program_id
          where r.college_id=$1
          order by r.sgpa desc nulls last limit 12`,
        [collegeId]
      );
      heading = `Top SGPA performers (${rows.length} shown)`;
      queryCards = rows.map((r, i) => ({
        id: r.id + i,
        title: r.full_name,
        sub: r.prog,
        metric: r.sgpa,
        tone: "info",
        href: `/org/campus/students/${r.id}?tab=results`,
      }));
    }
  }

  // Always compute compact live dropout-risk & placement readiness watchlist for Home.
  const rawStudents = await campusQueryParams<{
    id: string;
    full_name: string;
    roll_no: string | null;
    prog: string;
    att: string;
    sgpa: string | null;
    backlogs: string;
  }>(
    `select s.id, s.full_name, s.roll_no, p.name prog,
            coalesce((select round(100.0*sum(a.classes_attended)/nullif(sum(a.classes_held),0),1) from att.course_attendance a where a.student_id=s.id), 100)::text att,
            (select round(avg(r.sgpa),2)::text from exam.semester_results r where r.student_id=s.id) sgpa,
            (select count(*) from exam.course_results c where c.student_id=s.id and c.status='fail')::text backlogs
       from sis.students s join acad.programs p on p.id=s.program_id
      where s.college_id=$1 and s.status='active'
      limit 350`,
    [collegeId]
  );

  const watchlist = rawStudents
    .map((s) => {
      const att = Number(s.att);
      const sgpa = s.sgpa !== null ? Number(s.sgpa) : 7;
      const backlogs = Number(s.backlogs);
      const riskScore = Math.min(
        100,
        Math.round((att < 75 ? (75 - att) * 2.2 : 0) + backlogs * 18 + (sgpa < 6.5 ? (6.5 - sgpa) * 16 : 0))
      );
      const readiness = Math.max(0, Math.min(100, Math.round(sgpa * 8.5 + (att >= 75 ? 12 : 0) - backlogs * 12)));
      return { ...s, att, sgpa, backlogs, riskScore, readiness };
    })
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 6);

  return (
    <section aria-label="AI insights and query" className="flex flex-col gap-4" style={tintStyle("home")}>
      {/* Plain-English Query Panel */}
      <article className="cos-card overflow-hidden">
        <div className="cos-panel-head">
          <div className="flex items-center gap-2">
            <h2 className="font-lp-display text-[13.5px] font-semibold text-[var(--m-ink)]">
              Ask Campus OS
            </h2>
          </div>
          {trimmed && (
            <Link
              href="/org/campus"
              className="cos-mono text-[11px] font-semibold text-[var(--m-muted)] hover:text-[var(--m-ink)]"
            >
              clear
            </Link>
          )}
        </div>

        <div className="flex flex-col gap-3 p-4">
          <form method="get" action="/org/campus" className="flex flex-wrap gap-2">
            <div className="relative min-w-[240px] flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--m-off)]"
                aria-hidden="true"
              />
              <input
                name="q"
                defaultValue={trimmed}
                placeholder="Ask e.g. show attendance below 75% in CSE, high dropout risk, or selected students"
                className="o-input !pl-9 !text-[13px]"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[var(--m-accent)] px-4 py-2 text-[12.5px] font-semibold text-[#fff] transition-colors hover:bg-[var(--m-accent-deep)]"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {NLQ_EXAMPLES.map((ex) => (
              <Link
                key={ex}
                href={`/org/campus?q=${encodeURIComponent(ex)}`}
                className="rounded-full border border-[var(--m-rule)] bg-[#faf9f5] px-3 py-1 text-[11.5px] font-medium text-[var(--m-muted)] transition-colors hover:border-[var(--m-accent)] hover:text-[var(--m-ink)]"
              >
                {ex}
              </Link>
            ))}
          </div>

          {trimmed && (
            <div className="mt-2 border-t border-[var(--m-rule)] pt-3">
              <p className="mb-2.5 text-[12.5px] font-semibold text-[var(--m-ink)]">{heading}</p>
              {queryCards.length === 0 ? (
                <p className="text-[12.5px] text-[var(--m-muted)]">No matching records found.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {queryCards.map((c) => (
                    <Link
                      key={c.id}
                      href={c.href}
                      className="cos-kpi-panel block p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-[13.5px] font-semibold text-[var(--m-ink)]">
                          {c.title}
                        </p>
                        <Pill tone={c.tone}>{c.metric}</Pill>
                      </div>
                      <p className="mt-1 truncate text-[11.5px] text-[var(--m-muted)]">{c.sub}</p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </article>

      {/* Dropout-Risk & Placement Readiness Forecasting Watchlist */}
      {watchlist.length > 0 && (
        <article className="cos-card overflow-hidden">
          <div className="cos-panel-head">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#d97706]" aria-hidden="true" />
              <h2 className="font-lp-display text-[13.5px] font-semibold text-[var(--m-ink)]">
                Dropout-risk & placement readiness watchlist
              </h2>
              <span className="cos-mono rounded bg-[var(--m-ground)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--m-muted)]">
                Rule-based
              </span>
            </div>
            <Link
              href="/org/campus/attendance"
              className="cos-mono inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--m-accent-ink)] hover:underline"
            >
              review attendance <ArrowRight size={11} aria-hidden="true" />
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {watchlist.map((s) => {
              const tier =
                s.riskScore >= 50
                  ? { label: "High risk", tone: "bad" as const }
                  : s.riskScore >= 25
                    ? { label: "Watch", tone: "warn" as const }
                    : { label: "Stable", tone: "ok" as const };
              return (
                <Link
                  key={s.id}
                  href={`/org/campus/students/${s.id}`}
                  className="cos-kpi-panel flex flex-col gap-2.5 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-lp-display text-[14.5px] font-semibold text-[var(--m-ink)]">
                        {s.full_name}
                      </p>
                      <p className="cos-mono truncate text-[11px] text-[var(--m-muted)]">
                        {s.roll_no ?? "No roll no."} · {s.prog}
                      </p>
                    </div>
                    <Pill tone={tier.tone}>{tier.label}</Pill>
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-[var(--m-rule)] rounded-lg border border-[var(--m-rule)] bg-[#faf9f5] text-center">
                    <div className="py-1.5">
                      <p className="cos-num text-[14px] text-[var(--m-ink)]">{s.att.toFixed(1)}%</p>
                      <p className="text-[10px] text-[var(--m-muted)]">Att.</p>
                    </div>
                    <div className="py-1.5">
                      <p className="cos-num text-[14px] text-[var(--m-ink)]">{s.sgpa.toFixed(2)}</p>
                      <p className="text-[10px] text-[var(--m-muted)]">SGPA</p>
                    </div>
                    <div className="py-1.5">
                      <p className="cos-num text-[14px] text-[var(--m-ink)]">{s.backlogs}</p>
                      <p className="text-[10px] text-[var(--m-muted)]">Backlogs</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--m-muted)]">Placement readiness</span>
                    <span className="cos-mono font-semibold text-[#0c1020]">{s.readiness}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--m-ground)]">
                    <div
                      className="cos-bar h-full rounded-full bg-[#4361ee]"
                      style={{ width: `${s.readiness}%` }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </article>
      )}
    </section>
  );
}
