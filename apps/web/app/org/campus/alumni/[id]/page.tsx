import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { campusCollegeId, campusQueryParams } from "@/lib/campus/db";
import { Card, KV, ProfileHeader } from "@/components/campus/ProfileKit";
import { OpsFormPanel } from "@/components/campus/OpsFormPanel";
import { alumniFields } from "@/components/campus/AlumniViews";
import { updateAlumniAction } from "@/app/org/campus/ops-actions";
import { EmptyState } from "@/components/org/ui";
import "@/components/campus/campus.css";
import "@/components/campus/alumni.css";

export const metadata: Metadata = { title: "Alumnus — Campus OS" };
const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const day = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN")}`;

export default async function AlumnusPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await orgPageContext();
  if (ctx.kind !== "admin" && ctx.kind !== "leader") notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const collegeId = await campusCollegeId(ctx.institutionId);
  if (!collegeId) notFound();
  const [a] = await q<{ id: string; full_name: string; graduation_year: number | null; department_id: string | null; department: string | null; programme: string | null; company: string | null; role_title: string | null; city: string | null; email: string | null; linkedin_url: string | null; willing_to_mentor: boolean; student_id: string | null; created_at: Date }>(
    "select a.*, d.name department from campus_ops.alumni a left join acad.departments d on d.id=a.department_id where a.id=$1 and a.college_id=$2", [id, collegeId]);
  if (!a) notFound();
  const [mentees, gifts, depts] = await Promise.all([
    q<{ id: string; student_id: string; student: string; topic: string; status: string; created_at: Date }>("select m.id, s.id student_id, s.full_name student, m.topic, m.status, m.created_at from campus_ops.alumni_mentoring m join sis.students s on s.id=m.student_id where m.alumni_id=$1 and m.college_id=$2 order by m.created_at desc", [id, collegeId]),
    q<{ id: string; amount: string; purpose: string; donated_on: Date }>("select id, amount::text, purpose, donated_on from campus_ops.alumni_donations where alumni_id=$1 and college_id=$2 order by donated_on desc", [id, collegeId]),
    q<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", [collegeId]),
  ]);
  const given = gifts.reduce((s, g) => s + Number(g.amount), 0);
  return (
    <div className="flex flex-col gap-5">
      <ProfileHeader tint="alumni" name={a.full_name} back={{ href: "/org/campus/alumni?v=directory", label: "Alumni" }}
        lines={[[a.role_title, a.company].filter(Boolean).join(" at ") || "Career details pending", [a.programme, a.graduation_year ? `Class of ${a.graduation_year}` : null, a.department].filter(Boolean).join(" · ")]}
        chips={[...(a.willing_to_mentor ? [{ label: "Open to mentor", tone: "ok" as const }] : []), ...(a.city ? [{ label: a.city, tone: "neutral" as const }] : []), ...(given ? [{ label: `Gave ${inr(given)}`, tone: "info" as const }] : [])]} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Details"><KV items={[["Email", a.email], ["LinkedIn", a.linkedin_url ? <a key="l" href={a.linkedin_url} target="_blank" rel="noopener noreferrer" className="underline">{a.linkedin_url.replace(/^https:\/\//, "")}</a> : null], ["City", a.city], ["Programme", a.programme], ["Batch", a.graduation_year], ["In the directory since", day(a.created_at)]]} /></Card>
        <Card title="Mentoring">{mentees.length === 0 ? <p className="al-note">{a.willing_to_mentor ? "Open to mentor, with no student paired yet." : "Not mentoring. Turn it on below if they agree."}</p> : (
          <ul className="al-ledger">{mentees.map((m) => <li key={m.id}><span><Link href={`/org/campus/students/${m.student_id}`}>{m.student}</Link><small>{m.topic} · since {day(m.created_at)}</small></span><b className="text-[12px] capitalize">{m.status}</b></li>)}</ul>)}</Card>
      </div>
      <Card title="Giving back">{gifts.length === 0 ? <EmptyState title="No gifts recorded" body="Gifts linked to this alumnus in Giving show up here." /> : <ul className="al-ledger">{gifts.map((g) => <li key={g.id}><span>{g.purpose}<small>{day(g.donated_on)}</small></span><b>{inr(g.amount)}</b></li>)}</ul>}</Card>
      {ctx.kind === "admin" && <OpsFormPanel title="Edit details" subtitle="Keep their career up to date so the network stays useful." buttonLabel="Edit" submitLabel="Save changes" action={updateAlumniAction} fields={[{ name: "id", label: "", type: "hidden", defaultValue: a.id }, ...alumniFields(depts, a)]} />}
    </div>
  );
}
