import { HostelCorner } from "@/components/campus/HostelCorner";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusAccess } from "@/lib/campus/access";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { decryptPii } from "@/lib/campus/pii-read";
import { Card, KV, ProfileHeader, ProfileTabs } from "@/components/campus/ProfileKit";
import { CareerPerformance, PulseProfile } from "@/components/campus/CareerViews";
import { DataTable, type TableRow } from "@/components/campus/DataTable";
import { EmptyState, Pill } from "@/components/org/ui";
import { StatCard, tintStyle } from "@/components/campus/Cards";
import type { ReactNode } from "react";
import { EditStudent, RemarkForm } from "@/components/campus/StudentForms";

const TINT = "students";
const Fact = ({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: string }) => <StatCard tint={TINT} label={label} value={<span className={tone}>{value}</span>} hint={hint} />;

export const metadata: Metadata = { title: "Student — Campus OS" };

const TABS = [
  { key: "overview", label: "Overview" }, { key: "placements", label: "Placements" }, { key: "passes", label: "Gate passes" }, { key: "fees", label: "Fees" }, { key: "results", label: "Results" }, { key: "attendance", label: "Attendance" },
  { key: "performance", label: "Career performance" }, { key: "remarks", label: "Remarks" }, { key: "timeline", label: "Timeline" },
];
const plain = (rows: unknown[]): TableRow[] => (rows as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : typeof v === "bigint" ? Number(v) : ((v as TableRow[string]) ?? null)])));
const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN")}`;
const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const sentimentTone = (s: string | null) => (s === "positive" ? "ok" : s === "negative" ? "bad" : s === "concern" ? "warn" : "neutral");

export default async function StudentProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; sem?: string; view?: string; section?: string }> }) {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const money = (await campusAccess(ctx.institutionId, ctx.role)).money;
  const sp = await searchParams;
  const canEdit = ctx.kind === "admin";
  const tabs = [...(money ? TABS : TABS.filter((t) => t.key !== "fees")), ...(canEdit ? [{ key: "edit", label: "Edit" }] : [])];
  const tab = tabs.some((t) => t.key === sp.tab) ? sp.tab! : "overview";
  const P = [collegeId, id];

  const [stu] = await q<{ full_name: string; roll_no: string | null; admission_no: string; email: string | null; phone_enc: string | null; dob: Date | null; gender: string | null; status: string; program: string; stream: string | null; year_label: string; semester: number | null; section: string | null; residence: string | null; hostel_block: string | null; room_no: string | null; transport: string | null; bus_route: string | null; bus_stop: string | null; avatar_url: string | null; portfolio_slug: string | null; portfolio_public: boolean | null }>(
    `select s.full_name, s.roll_no, s.admission_no, s.email, s.phone_enc, s.dob, s.gender, s.status, p.name program, p.stream, y.label year_label,
            (select max(x.semester) from acad.section_students x where x.student_id=s.id) semester,
            (select sec.name from acad.section_students x join acad.sections sec on sec.id=x.section_id where x.student_id=s.id order by x.semester desc limit 1) section,
            v.residence, v.hostel_block, v.room_no, v.transport, v.bus_route, v.bus_stop, pr.avatar_url, pr.portfolio_slug, pr.portfolio_public
       from sis.students s join acad.programs p on p.id=s.program_id join acad.academic_years y on y.id=s.academic_year_id
       left join campus.student_services v on v.student_id=s.id left join public.profiles pr on lower(pr.email)=lower(s.email)
      where s.college_id=$1 and s.id=$2`, P);
  if (!stu) notFound();
  const [offeredRows, activeOutPassRows] = await Promise.all([
    q<{ company: string; role: string; package_text: string | null; ctc_lpa: string | null }>(
      `select co.name company, d.role, d.package_text, d.ctc_lpa::text
         from placement.applications a
         join placement.drives d on d.id=a.drive_id
         join placement.companies co on co.id=d.company_id
        where a.college_id=$1 and a.student_id=$2 and a.status='offered'
        order by d.ctc_lpa desc nulls last, a.updated_at desc`,
      P
    ),
    q<{ pass_code: string | null; exit_period: string | null }>(
      `select pass_code, exit_period
         from campus_ops.gate_passes
        where college_id=$1 and student_id=$2 and status='exited'
        order by exited_at desc nulls last, issued_at desc
        limit 1`,
      P
    ),
  ]);
  const yearOfStudy = stu.semester ? Math.ceil(stu.semester / 2) : null;
  const base = `/org/campus/students/${id}`;

  const body = await (async () => {
    if (tab === "passes") {
      const gps = await q<{
        id: string;
        pass_code: string | null;
        reason: string;
        exit_period: string | null;
        attendance_note: string | null;
        status: string;
        issued_at: Date;
        exited_at: Date | null;
        returned_at: Date | null;
        issued_by_name: string | null;
        scanned_by_out: string | null;
        parent_phone: string | null;
      }>(
        `select id, pass_code, reason, exit_period, attendance_note, status, issued_at, exited_at, returned_at,
                issued_by_name, scanned_by_out, parent_phone
           from campus_ops.gate_passes
          where college_id=$1 and student_id=$2
          order by issued_at desc`,
        P
      );
      if (gps.length === 0) {
        return <EmptyState title="No gate passes recorded" body="Digital gate passes issued for this student and security exit/return scans appear here." />;
      }
      const fmtDt = (dt: Date | null) =>
        dt ? dt.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
      return (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {gps.map((g) => (
            <article key={g.id} className="cos-card flex flex-col gap-2.5 p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="cos-mono text-[12px] font-bold text-[var(--m-ink)]">{g.pass_code ?? "GP"}</span>
                <Pill tone={g.status === "returned" ? "ok" : g.status === "exited" ? "warn" : g.status === "cancelled" ? "bad" : "info"}>
                  {g.status === "exited" ? "Off campus" : g.status}
                </Pill>
              </div>
              <p className="text-[13.5px] font-medium text-[var(--m-ink)]">{g.reason}</p>
              {g.exit_period && <p className="cos-mono text-[11px] font-semibold text-[#4361ee]">{g.exit_period}</p>}
              {g.attendance_note && <p className="rounded-lg bg-[#fef4e6] px-2.5 py-1.5 text-[12px] text-[#a14b07]">{g.attendance_note}</p>}
              <dl className="mt-1 grid grid-cols-2 gap-2 text-[11px] text-[var(--m-muted)]">
                <div><dt className="uppercase text-[var(--m-off)]">Issued</dt><dd className="cos-mono text-[var(--m-ink)]">{fmtDt(g.issued_at)}</dd></div>
                {g.exited_at && <div><dt className="uppercase text-[var(--m-off)]">Exited</dt><dd className="cos-mono text-[#a14b07]">{fmtDt(g.exited_at)}</dd></div>}
                {g.returned_at && <div><dt className="uppercase text-[var(--m-off)]">Returned</dt><dd className="cos-mono text-[#0c1020]">{fmtDt(g.returned_at)}</dd></div>}
              </dl>
              {g.parent_phone && <p className="cos-mono text-[10.5px] text-[#0c1020]">Parent SMS: {g.parent_phone}</p>}
            </article>
          ))}
        </div>
      );
    }
    if (tab === "placements") {
      const apps = await q<{
        id: string;
        company: string;
        website: string | null;
        role: string;
        package_text: string | null;
        ctc_lpa: string | null;
        visit_type: string;
        venue: string | null;
        drive_on: Date | null;
        status: string;
        updated_at: Date;
      }>(
        `select a.id, co.name company, co.website, d.role, d.package_text, d.ctc_lpa::text, d.visit_type, d.venue, d.drive_on, a.status, a.updated_at
           from placement.applications a
           join placement.drives d on d.id=a.drive_id
           join placement.companies co on co.id=d.company_id
          where a.college_id=$1 and a.student_id=$2
          order by case a.status when 'offered' then 1 when 'shortlisted' then 2 when 'applied' then 3 else 4 end, a.updated_at desc`,
        P
      );
      if (apps.length === 0) {
        return (
          <EmptyState
            title="No placement activity yet"
            body="Company visits this student accepts, gets shortlisted for, or is selected for will appear here automatically."
          />
        );
      }
      const badgeOf = (st: string) =>
        st === "offered"
          ? { label: "Selected", tone: "ok" as const }
          : st === "shortlisted"
            ? { label: "Shortlisted", tone: "info" as const }
            : st === "applied"
              ? { label: "Accepted / Attending", tone: "warn" as const }
              : { label: "Not selected / Declined", tone: "neutral" as const };
      return (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {apps.map((a) => {
            const b = badgeOf(a.status);
            const pkg =
              a.package_text?.trim() ||
              (a.ctc_lpa && Number(a.ctc_lpa) > 0
                ? `₹${Number(a.ctc_lpa).toFixed(1).replace(/\.0$/, "")} LPA`
                : null);
            return (
              <article key={a.id} className="cos-card flex flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-lp-display text-[16px] font-semibold text-[var(--m-ink)]">
                      {a.company}
                    </h3>
                    <p className="truncate text-[13px] text-[var(--m-muted)]">{a.role}</p>
                  </div>
                  <Pill tone={b.tone}>{b.label}</Pill>
                </div>
                {pkg && (
                  <p className="cos-num inline-flex w-fit rounded-lg border border-[#cfd6f7] bg-[#eef1fb] px-2.5 py-1 text-[14px] text-[#0c1020]">
                    {pkg}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--m-rule)] pt-3 text-[12px] text-[var(--m-muted)]">
                  <span className="capitalize">{a.visit_type}</span>
                  {a.venue && <span>· {a.venue}</span>}
                  {a.drive_on && (
                    <span>
                      · Drive{" "}
                      {a.drive_on.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  )}
                  {a.website && (
                    <a
                      href={a.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto font-semibold text-[var(--m-accent-ink)] hover:underline"
                    >
                      Website
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      );
    }
    if (tab === "overview") {
      const [g, fee, sgpa, att] = await Promise.all([
        q<{ name: string; relation: string; phone_enc: string | null; email: string | null }>("select name, relation, phone_enc, email from sis.guardians where college_id=$1 and student_id=$2 order by relation", P),
        q<{ due: string; paid: string }>("select coalesce(sum(amount_due),0) due, coalesce(sum(amount_paid),0) paid from fin.fee_ledger where college_id=$1 and student_id=$2", P),
        q<{ cgpa: string | null; latest: string | null }>("select round(sum(sgpa*credits_earned)/nullif(sum(credits_earned),0),2) cgpa, (array_agg(sgpa order by semester desc))[1] latest from exam.semester_results where college_id=$1 and student_id=$2", P),
        q<{ pct: string | null }>("select round(100.0*sum(classes_attended)/nullif(sum(classes_held),0),1) pct from att.course_attendance where college_id=$1 and student_id=$2", P),
      ]);
      const owed = Number(fee[0].due) - Number(fee[0].paid);
      return (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Fact label="CGPA" value={sgpa[0].cgpa ?? "—"} hint={sgpa[0].latest ? `Latest SGPA ${sgpa[0].latest}` : undefined} />
            <Fact label="Attendance" value={att[0].pct ? `${att[0].pct}%` : "—"} tone={Number(att[0].pct) < 75 ? "text-[#b4141f]" : "text-app-charcoal"} hint={Number(att[0].pct) < 75 ? "Below the 75% line" : undefined} />
            {money && <Fact label="Fees paid" value={inr(fee[0].paid)} />}
            {money && <Fact label="Fees outstanding" value={inr(owed)} tone={owed > 0 ? "text-[#b4141f]" : "text-app-charcoal"} />}
          </div>
          <Card title="Personal details">
            <KV items={[["Admission number", stu.admission_no], ["Roll number", stu.roll_no ?? "Not issued yet"], ["Date of birth", stu.dob ? stu.dob.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : null], ["Gender", stu.gender ? stu.gender[0].toUpperCase() + stu.gender.slice(1) : null], ["Mobile", decryptPii(stu.phone_enc)], ["Email", stu.email]]} />
          </Card>
          <Card title="Class and campus">
            <KV items={[["Branch", stu.program], ["Stream", stu.stream], ["Year of study", yearOfStudy ? `Year ${yearOfStudy}, semester ${stu.semester}` : "Not placed in a class yet"], ["Section", stu.section], ["Stays", stu.residence === "hostel" ? `Hostel ${stu.hostel_block ?? ""}, room ${stu.room_no ?? ""}` : "At home (day scholar)"], ["Travel", stu.transport === "college_bus" ? `College bus: ${stu.bus_route}, ${stu.bus_stop}` : stu.transport === "own_vehicle" ? "Own vehicle" : "None"]]} />
          </Card>
          {canEdit && stu.residence === "hostel" && <HostelCorner collegeId={collegeId} studentId={id} forOffice where={[stu.hostel_block ? `Block ${stu.hostel_block}` : null, stu.room_no ? `Room ${stu.room_no}` : null].filter(Boolean).join(", ") || "Hostel"} />}
          <Card title="Parents and guardians">
            {g.length === 0 ? <p className="font-lp-body text-[13.5px] text-app-muted">No guardian is on file.</p> : <KV items={g.map((x) => [x.relation[0].toUpperCase() + x.relation.slice(1), `${x.name}${decryptPii(x.phone_enc) ? `, ${decryptPii(x.phone_enc)}` : ""}`])} />}
          </Card>
        </div>
      );
    }
    if (tab === "fees") {
      const [ledger, pays] = await Promise.all([
        q("select fee_type, description, amount_due, amount_paid, due_on, paid_on, receipt_no, status from fin.fee_ledger where college_id=$1 and student_id=$2 order by due_on", P),
        q("select amount, method, reference, status, paid_at from fin.payments where college_id=$1 and student_id=$2 order by paid_at desc", P),
      ]);
      return (
        <div className="flex flex-col gap-5">
          <h2 className="font-lp-body text-[15px] font-extrabold text-app-charcoal">Fee ledger</h2>
          {ledger.length ? <DataTable noun="fee lines" rows={plain(ledger)} columns={[{ key: "fee_type", label: "Fee" }, { key: "description", label: "Details" }, { key: "amount_due", label: "Due" }, { key: "amount_paid", label: "Paid" }, { key: "due_on", label: "Due on" }, { key: "receipt_no", label: "Receipt" }, { key: "status", label: "Status" }]} /> : <EmptyState title="No fees raised" body="No fee has been raised for this student." />}
          <h2 className="font-lp-body text-[15px] font-extrabold text-app-charcoal">Payments received</h2>
          {pays.length ? <DataTable noun="payments" rows={plain(pays)} columns={[{ key: "amount", label: "Amount" }, { key: "method", label: "Method" }, { key: "reference", label: "Reference" }, { key: "status", label: "Status" }, { key: "paid_at", label: "Paid" }]} /> : <EmptyState title="No payments yet" body="No payment has been received from this student." />}
        </div>
      );
    }
    if (tab === "results") {
      const sems = await q<{ semester: number; sgpa: string; credits_earned: string; result: string }>("select semester, sgpa, credits_earned, result from exam.semester_results where college_id=$1 and student_id=$2 order by semester", P);
      const chosen = Number(sp.sem) || sems[sems.length - 1]?.semester;
      const courses = chosen ? await q("select c.code, c.title, r.internal_total, r.external_marks, r.total_marks, r.grade, r.grade_points, r.status from exam.course_results r join acad.courses c on c.id=r.course_id where r.college_id=$1 and r.student_id=$2 and r.semester=$3 order by c.code", [...P, chosen]) : [];
      return (
        <div className="flex flex-col gap-5">
          {sems.length === 0 ? <EmptyState title="No results yet" body="No semester result has been published for this student." /> : (<>
            <DataTable noun="semesters" rows={plain(sems)} columns={[{ key: "semester", label: "Semester" }, { key: "sgpa", label: "SGPA" }, { key: "credits_earned", label: "Credits earned" }, { key: "result", label: "Result" }]} />
            <nav aria-label="Semester" className="flex flex-wrap gap-2">{sems.map((s) => <a key={s.semester} href={`${base}?tab=results&sem=${s.semester}`} className={`rounded-full border px-3.5 py-1.5 font-lp-body text-[13px] font-bold ${s.semester === chosen ? "border-[var(--m-ink)] bg-[var(--m-ink)] text-[#fff]" : "border-[var(--m-rule)] text-app-muted"}`}>Semester {s.semester}</a>)}</nav>
            <DataTable noun="courses" rows={plain(courses)} columns={[{ key: "code", label: "Code" }, { key: "title", label: "Course" }, { key: "internal_total", label: "Internal" }, { key: "external_marks", label: "External" }, { key: "total_marks", label: "Total" }, { key: "grade", label: "Grade" }, { key: "status", label: "Status" }]} />
          </>)}
        </div>
      );
    }
    if (tab === "attendance") {
      const rows = await q("select a.semester, c.code, c.title, a.classes_held held, a.classes_attended attended, round(100.0*a.classes_attended/nullif(a.classes_held,0),1) pct from att.course_attendance a join acad.courses c on c.id=a.course_id where a.college_id=$1 and a.student_id=$2 order by a.semester desc, c.code", P);
      return rows.length ? <DataTable noun="courses" rows={plain(rows)} columns={[{ key: "semester", label: "Semester" }, { key: "code", label: "Code" }, { key: "title", label: "Course" }, { key: "held", label: "Held" }, { key: "attended", label: "Attended" }, { key: "pct", label: "%" }]} /> : <EmptyState title="No attendance recorded" body="No class attendance has been marked for this student." />;
    }
    if (tab === "performance") return <CareerPerformance email={stu.email} collegeId={collegeId} studentId={id} />;
    if (tab === "edit") return <EditStudent id={id} student={stu} />;
    if (tab === "remarks") {
      const rows = await q<{ category: string; sentiment: string | null; body: string; author_role: string | null; author_name: string | null; created_at: Date }>("select category, sentiment, body, author_role, author_name, created_at from sis.student_remarks where college_id=$1 and student_id=$2 order by created_at desc", P);
      return (<div className="flex flex-col gap-4">{canEdit && <RemarkForm id={id} />}{rows.length === 0 ? <EmptyState title="No remarks" body="No teacher or office remark has been recorded for this student." /> : (
        <ul className="flex flex-col gap-3">{rows.map((r, i) => (<li key={i} className="o-card p-4"><div className="flex flex-wrap items-center gap-2"><Pill tone={sentimentTone(r.sentiment)}>{r.category}</Pill>{r.author_role && <span className="font-lp-body text-[12px] text-app-muted">{r.author_name ? `${r.author_name}, ${r.author_role}` : r.author_role}</span>}<span className="ml-auto font-lp-body text-[12px] text-app-muted">{r.created_at.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span></div><p className="mt-2 font-lp-body text-[14px] text-app-charcoal">{r.body}</p></li>))}</ul>
      )}</div>);
    }
    const ev = await q<{ kind: string; note: string | null; created_at: Date }>("select kind, note, created_at from sis.student_events where college_id=$1 and student_id=$2 order by created_at desc", P);
    return ev.length === 0 ? <EmptyState title="No timeline yet" body="Admission, promotion and status changes appear here." /> : (
      <ol className="flex flex-col gap-0 border-l-2 border-[var(--m-rule)] pl-5">{ev.map((e, i) => (<li key={i} className="relative pb-5"><span aria-hidden className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full bg-[var(--m-accent)]" /><p className="font-lp-body text-[14px] font-bold text-app-charcoal">{e.kind.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</p>{e.note && <p className="font-lp-body text-[13px] text-app-muted">{e.note}</p>}<p className="font-lp-body text-[12px] text-app-muted">{e.created_at.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</p></li>))}</ol>
    );
  })();

  return (
    <div className="pr flex flex-col gap-5" style={tintStyle(TINT)}>
      <ProfileHeader tint={TINT} name={stu.full_name} avatarUrl={stu.avatar_url} back={{ href: "/org/campus/students", label: "All students" }}
        lines={[stu.roll_no ? `Roll no. ${stu.roll_no}` : "Roll number not issued yet", `${stu.program}${stu.stream ? ` (${stu.stream})` : ""}`, yearOfStudy ? `Year ${yearOfStudy}` : "Year not set", stu.year_label]}
        chips={[
          { label: stu.status, tone: stu.status === "active" ? "ok" : "warn" },
          ...(activeOutPassRows.length > 0 ? [{ label: `Off campus · ${activeOutPassRows[0].pass_code ?? "Gate pass"}`, tone: "warn" as const }] : []),
          ...(offeredRows.length > 0 ? [{ label: `Placed · ${offeredRows[0].company}`, tone: "ok" as const }] : []),
          ...(stu.residence === "hostel" ? [{ label: "Hostel", tone: "info" as const }] : []),
          ...(stu.transport === "college_bus" ? [{ label: "College bus", tone: "info" as const }] : []),
        ]} />
      <ProfileTabs base={base} tabs={tabs} active={tab} />
      {body}
    </div>
  );
}
