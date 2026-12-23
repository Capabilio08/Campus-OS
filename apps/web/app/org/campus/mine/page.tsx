import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { requireViewer } from "@/lib/campus/viewer";
import { inScope, scopeParams } from "@/lib/campus/scope";
import { ink, initials } from "@/components/campus/people-shared";
import { EmptyState, PageHeader } from "@/components/org/ui";
import { LiveClasses } from "@/components/campus/LiveClasses";
import "@/components/campus/campus.css";

export const metadata: Metadata = { title: "My students — Campus OS" };
const PAGE = 48;

export default async function MyStudents({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { collegeId, viewer } = await requireViewer();
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 80) ?? "";
  const page = Math.max(1, Math.min(10000, Math.floor(Number(sp.page) || 1)));
  const from = `from sis.students s join acad.programs p on p.id=s.program_id where ${inScope(viewer)} and ($4 = '' or s.full_name ilike '%'||$4||'%' or s.roll_no ilike '%'||$4||'%' or s.admission_no ilike '%'||$4||'%')`;
  const params = [...scopeParams(collegeId, viewer), q];
  const [rows, [{ total }]] = await Promise.all([
    campusQueryParams<{ id: string; full_name: string; admission_no: string; roll_no: string | null; program: string }>(`select s.id, s.full_name, s.admission_no, s.roll_no, p.name program ${from} order by s.full_name, s.id limit ${PAGE} offset ${(page - 1) * PAGE}`, params),
    campusQueryParams<{ total: number }>(`select count(*)::int total ${from}`, params),
  ]);
  const scope = [viewer.departmentName && `the ${viewer.departmentName} department`, viewer.sections.length > 0 && `your ${viewer.sections.length} class${viewer.sections.length === 1 ? "" : "es"}`].filter(Boolean).join(" and ");
  const last = Math.max(1, Math.ceil(total / PAGE));
  const to = (n: number) => `/org/campus/mine?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="My students" subtitle={scope ? `${total} students in ${scope}.` : "No department or class is assigned to you yet."} />
      {viewer.departmentId && <LiveClasses collegeId={collegeId} departmentId={viewer.departmentId} title={`${viewer.departmentName ?? "Your department"} today`} />}
      <form className="sd-search" role="search"><Search size={20} aria-hidden /><input type="search" name="q" defaultValue={q} aria-label="Search my students" placeholder="Search by name, roll number or admission number" /><button type="submit">Search</button></form>
      {rows.length === 0 ? <EmptyState title="No students to show" body={scope ? "Check the spelling." : "Ask the office to assign your classes."} /> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <Link key={r.id} href={`/org/campus/mine/${r.id}`} className="sd-person">
              <span className="sd-avatar" aria-hidden style={{ background: ink(r.full_name) }}>{initials(r.full_name)}</span>
              <span className="min-w-0"><b>{r.full_name}</b><small>{r.roll_no ?? r.admission_no} · {r.program}</small></span>
            </Link>
          ))}
        </div>
      )}
      {last > 1 && <nav aria-label="Pages" className="flex justify-between">{page > 1 ? <Link className="sd-chip" href={to(page - 1)}>← Previous</Link> : <span />}<span className="text-[13px]">Page {page} of {last}</span>{page < last ? <Link className="sd-chip" href={to(page + 1)}>Next →</Link> : <span />}</nav>}
    </div>
  );
}
