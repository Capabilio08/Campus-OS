import { ActionForm } from "./ActionForm";
import { Field } from "./Form";
import type { FormState } from "@/lib/campus/auth";

export interface ProfileValues { headline: string | null; bio: string | null; qualifications: string | null; expertise: string[] | null; experience_years: number | null; scholar_url: string | null; orcid: string | null; linkedin_url: string | null; website_url: string | null; office_room: string | null; office_hours: string | null }
type Act = (s: FormState, f: FormData) => Promise<FormState>;
const KIND: Record<string, string> = { paper: "Paper", thesis: "Thesis", research: "Research", book: "Book", patent: "Patent", other: "Talk or other" };

/** The academic profile form: the same fields for the college office and for the staff member editing their own. */
export function ProfileForm({ action, values, fallbackQualification, hidden }: { action: Act; values: ProfileValues | null; fallbackQualification?: string | null; hidden?: Record<string, string> }) {
  const v = values;
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2">
      {Object.entries(hidden ?? {}).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}
      <Field label="Headline" hint="One line, such as “Associate Professor, Power Systems”"><input name="headline" className="o-input" defaultValue={v?.headline ?? ""} maxLength={120} /></Field>
      <Field label="Qualifications" hint="Separate with commas: Ph.D, M.Tech"><input name="qualifications" className="o-input" defaultValue={v?.qualifications ?? fallbackQualification ?? ""} maxLength={300} /></Field>
      <Field label="Biography" wide><textarea name="bio" className="o-input" rows={5} defaultValue={v?.bio ?? ""} maxLength={1200} /></Field>
      <Field label="Research interests" hint="Up to 12, separated by commas" wide><input name="expertise" className="o-input" defaultValue={v?.expertise?.join(", ") ?? ""} /></Field>
      <Field label="Years of experience"><input name="years" className="o-input" inputMode="numeric" defaultValue={v?.experience_years ?? ""} /></Field>
      <Field label="ORCID" hint="0000-0002-1825-0097"><input name="orcid" className="o-input" defaultValue={v?.orcid ?? ""} /></Field>
      <Field label="Google Scholar"><input name="scholar" className="o-input" defaultValue={v?.scholar_url ?? ""} /></Field>
      <Field label="LinkedIn"><input name="linkedin" className="o-input" defaultValue={v?.linkedin_url ?? ""} /></Field>
      <Field label="Website or lab page"><input name="website" className="o-input" defaultValue={v?.website_url ?? ""} /></Field>
      <Field label="Room"><input name="room" className="o-input" defaultValue={v?.office_room ?? ""} maxLength={40} /></Field>
      <Field label="Office hours" wide><input name="hours" className="o-input" defaultValue={v?.office_hours ?? ""} maxLength={120} /></Field>
      <div><button type="submit" className="o-btn">Save profile</button></div>
    </ActionForm>
  );
}

export function PublicationForm({ action, hidden }: { action: Act; hidden?: Record<string, string> }) {
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2">
      {Object.entries(hidden ?? {}).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}
      <Field label="Title" wide><input name="title" className="o-input" required maxLength={200} /></Field>
      <Field label="Type"><select name="kind" className="o-input" defaultValue="paper">{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Journal, conference or publisher"><input name="venue" className="o-input" maxLength={120} /></Field>
      <Field label="Year"><input name="year" className="o-input" inputMode="numeric" maxLength={4} /></Field>
      <Field label="Link or DOI address"><input name="url" className="o-input" /></Field>
      <div><button type="submit" className="o-btn">Add</button></div>
    </ActionForm>
  );
}
