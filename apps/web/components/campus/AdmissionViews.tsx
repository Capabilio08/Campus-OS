import Link from "next/link";
import { campusQuery } from "@/lib/campus/db";
import { EmptyState, Panel, Pill } from "@/components/org/ui";
import { ActionForm } from "./ActionForm";
import { Field } from "./Form";
import { addEnquiryAction, enquiryStatusAction, seatsAction } from "@/app/org/campus/admissions/actions";

interface Opt { id: string; label: string }
const options = (list: Opt[]) => list.map((o) => <option key={o.id} value={o.id}>{o.label}</option>);
const lists = (collegeId: string) => Promise.all([
  campusQuery<Opt>("select id, name || coalesce(' — ' || stream, '') label from acad.programs where college_id=$1 order by 2", collegeId),
  campusQuery<Opt>("select id, label from acad.academic_years where college_id=$1 order by starts_on desc", collegeId),
]);
const row = "flex flex-wrap items-center justify-between gap-3 border-b border-[var(--m-rule)] py-3 last:border-0";
const Button = ({ name, value, children, ghost }: { name?: string; value?: string; children: string; ghost?: boolean }) => <button type="submit" name={name} value={value} className={ghost ? "o-btn o-btn-ghost" : "o-btn"}>{children}</button>;

export async function AdmissionView({ collegeId, view, canEdit }: { collegeId: string; view: string; canEdit: boolean }) {
  const [programs, years] = await lists(collegeId);

  if (view === "enquiries") {
    const rows = await campusQuery<{ id: string; name: string; mobile: string; note: string | null; status: string; program: string | null; day: string }>(
      `select e.id, e.name, e.mobile, e.note, e.status, p.name program, to_char(e.created_at,'DD Mon YYYY') as day from adm.enquiries e left join acad.programs p on p.id=e.program_id where e.college_id=$1 order by (e.status in ('applied','closed')), e.created_at desc limit 300`, collegeId);
    return (
      <div className="flex flex-col gap-4">
        {canEdit && <Panel title="New enquiry"><ActionForm action={addEnquiryAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><input name="name" className="o-input" required /></Field>
          <Field label="Mobile"><input name="mobile" className="o-input" inputMode="tel" required /></Field>
          <Field label="Interested in"><select name="programId" className="o-input" defaultValue=""><option value="">Not decided</option>{options(programs)}</select></Field>
          <Field label="Note"><input name="note" className="o-input" maxLength={500} /></Field>
          <div><Button>Save enquiry</Button></div>
        </ActionForm></Panel>}
        {rows.length === 0 ? <EmptyState title="No enquiries yet" body="Walk-ins and phone enquiries entered here appear in this list." /> : (
          <Panel title="Enquiries">{rows.map((r) => (
            <div key={r.id} className={row}>
              <div><p className="font-semibold">{r.name} · {r.mobile}</p><p className="text-[12.5px] text-[var(--m-muted)]">{r.program ?? "Programme not decided"} · {r.day} · {r.status === "applied" ? "admitted" : r.status.replace("_", " ")}{r.note ? ` · ${r.note}` : ""}</p></div>
              {canEdit && r.status !== "closed" && r.status !== "applied" && <ActionForm action={enquiryStatusAction} className="flex flex-wrap gap-2"><input type="hidden" name="id" value={r.id} />
                <Link className="o-btn" href={`/org/campus/admissions/new?enquiry=${r.id}`}>Admit</Link><Button name="status" value="followed_up" ghost>Followed up</Button><Button name="status" value="closed" ghost>Close</Button></ActionForm>}
            </div>))}</Panel>)}
      </div>
    );
  }

  const rows = await campusQuery<{ program_id: string; academic_year_id: string; program: string; year: string; seats: number; admitted: number }>(
    `select m.program_id, m.academic_year_id, p.name program, y.label as year, m.seats,
            (select count(*)::int from sis.students s where s.program_id=m.program_id and s.academic_year_id=m.academic_year_id and s.status='active') admitted
       from adm.seat_matrix m join acad.programs p on p.id=m.program_id join acad.academic_years y on y.id=m.academic_year_id
      where m.college_id=$1 order by y.label desc, p.name`, collegeId);
  return (
    <div className="flex flex-col gap-4">
      {canEdit && <Panel title="Set seats"><ActionForm action={seatsAction} className="grid gap-4 sm:grid-cols-4">
        <Field label="Programme"><select name="programId" className="o-input" required>{options(programs)}</select></Field>
        <Field label="Year"><select name="academicYearId" className="o-input" required>{options(years)}</select></Field>
        <Field label="Seats"><input name="seats" type="number" min={0} className="o-input" required /></Field>
        <div className="self-end"><Button>Save</Button></div>
      </ActionForm></Panel>}
      {rows.length === 0 ? <EmptyState title="No seats set yet" body="Set the seats for a programme to see how many are filled." /> : (
        <Panel title="Seats filled">{rows.map((r) => (
          <div key={r.program_id + r.academic_year_id} className={row}>
            <div><p className="font-semibold">{r.program} · {r.year}</p><p className="text-[12.5px] text-[var(--m-muted)]">{r.seats} seats · {r.admitted} admitted</p></div>
            <Pill tone={r.admitted >= r.seats ? "warn" : "ok"}>{r.admitted > r.seats ? `${r.admitted - r.seats} over` : r.admitted === r.seats ? "Full" : `${r.seats - r.admitted} vacant`}</Pill>
          </div>))}</Panel>)}
    </div>
  );
}
