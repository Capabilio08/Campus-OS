import { ActionForm } from "./ActionForm";
import { Field } from "./Form";
import { Panel } from "@/components/org/ui";
import { addRemarkAction, saveDetailsAction, setStatusAction } from "@/app/org/campus/students/[id]/actions";

export function EditStudent({ id, student }: { id: string; student: { full_name: string; roll_no: string | null; email: string | null; dob: Date | null; gender: string | null; status: string } }) {
  const dob = student.dob ? `${student.dob.getFullYear()}-${String(student.dob.getMonth() + 1).padStart(2, "0")}-${String(student.dob.getDate()).padStart(2, "0")}` : "";
  return (
    <div className="flex flex-col gap-4">
      <Panel title="Edit details">
        <ActionForm action={saveDetailsAction} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="studentId" value={id} />
          <Field label="Full name"><input name="fullName" className="o-input" defaultValue={student.full_name} required /></Field>
          <Field label="Roll number"><input name="rollNo" className="o-input" defaultValue={student.roll_no ?? ""} /></Field>
          <Field label="Email" hint="The student signs in with this."><input name="email" type="email" className="o-input" defaultValue={student.email ?? ""} /></Field>
          <Field label="New mobile number" hint="Leave blank to keep the current one."><input name="mobile" inputMode="tel" className="o-input" /></Field>
          <Field label="Date of birth"><input name="dob" type="date" className="o-input" defaultValue={dob} /></Field>
          <Field label="Gender"><select name="gender" className="o-input" defaultValue={student.gender ?? ""}><option value="">Not stated</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></Field>
          <div><button type="submit" className="o-btn">Save details</button></div>
        </ActionForm>
      </Panel>
      <Panel title="Change status">
        <ActionForm action={setStatusAction} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="studentId" value={id} />
          <Field label="Status"><select name="status" className="o-input" defaultValue={student.status}><option value="active">Active</option><option value="suspended">Suspended</option><option value="withdrawn">Withdrawn</option><option value="graduated">Graduated</option></select></Field>
          <Field label="Reason" hint="Kept on the student’s timeline. Graduated, withdrawn and suspended students can no longer open the campus community; the college keeps their record."><input name="reason" className="o-input" required /></Field>
          <div><button type="submit" className="o-btn o-btn-ghost">Change status</button></div>
        </ActionForm>
      </Panel>
    </div>
  );
}

export function RemarkForm({ id }: { id: string }) {
  return (
    <Panel title="Add a remark">
      <ActionForm action={addRemarkAction} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="studentId" value={id} />
        <Field label="About"><select name="category" className="o-input"><option value="academic">Academic</option><option value="discipline">Discipline</option><option value="physical">Physical</option><option value="hostel">Hostel</option><option value="achievement">Achievement</option><option value="general">General</option></select></Field>
        <Field label="Tone"><select name="sentiment" className="o-input" defaultValue="neutral"><option value="positive">Positive</option><option value="neutral">Neutral</option><option value="concern">Concern</option></select></Field>
        <Field label="Remark" wide><textarea name="body" className="o-input" rows={3} minLength={3} maxLength={1000} required /></Field>
        <div><button type="submit" className="o-btn">Add remark</button></div>
      </ActionForm>
    </Panel>
  );
}
