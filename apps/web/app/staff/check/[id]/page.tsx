import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { orgPageContext } from "@/lib/org/page";
import { untyped } from "@/lib/org/db";
import { loadQuestionsByIds } from "@/lib/staff/questions";
import { toPublic } from "@/lib/staff/diagnostic";
import { DiagnosticRunner } from "@/components/staff/DiagnosticRunner";
import { PageHeader } from "@/components/org/ui";

export const metadata: Metadata = { title: "Subject check — Capabilio Staff" };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function StaffCheckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { ctx, service } = await orgPageContext();
  const { data } = await untyped(service).from("staff_diagnostics").select("id, membership_id, assignment_id, status, question_ids").eq("id", id).maybeSingle();
  const d = data as { id: string; membership_id: string; assignment_id: string; status: string; question_ids: string[] } | null;
  if (!d || d.membership_id !== ctx.membershipId) notFound();
  const back = `/staff/subjects/${d.assignment_id}`;
  if (d.status !== "in_progress") redirect(back);
  const questions = (await loadQuestionsByIds(service, d.question_ids)).map(toPublic);
  return (
    <>
      <PageHeader title="Subject check" subtitle="Answer as you would teach it. There is no timer. Questions you see here will not be asked again in any later assessment." />
      <DiagnosticRunner diagnosticId={d.id} questions={questions} backHref={back} />
    </>
  );
}
