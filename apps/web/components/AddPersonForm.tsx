'use client';

import { useActionState } from 'react';
import { UserPlus } from 'lucide-react';
import { NameLookup } from './NameLookup';

export interface AddState { error?: string; duplicate?: boolean; values?: Record<string, string> }
type Action = (prev: AddState, data: FormData) => Promise<AddState>;
const DESIGNATIONS = ['Driver', 'Cleaner', 'Security guard', 'Gardener', 'Electrician', 'Plumber', 'Cook', 'Peon', 'Attender', 'Clerk', 'Lab assistant', 'Librarian', 'Accountant', 'Assistant Professor', 'Associate Professor', 'Professor', 'Lecturer'];

/** One form for everyone: a name and a mobile number is enough, and an email is only needed for people who will sign in. */
export function AddPersonForm({ action, roles, departments, college, initialRole }: { action: Action; roles: { code: string; name: string }[]; departments: { id: string; name: string }[]; college: string; initialRole?: string }) {
  const [state, run, pending] = useActionState(action, {} as AddState);
  const v = state.values ?? {};
  return (
    <form action={run} className="ap-form">
      <input type="hidden" name="college" value={college} />
      {state.error && <p className="notice notice-error ap-wide" role="alert">{state.error}</p>}
      <div className="ap-wide"><NameLookup name="fullName" label="Full name" required initial={v.fullName ?? ''} placeholder="As they should appear everywhere" /></div>
      <label>Mobile number<input name="phone" type="tel" inputMode="tel" autoComplete="off" defaultValue={v.phone} placeholder="98480 12345" maxLength={18} /></label>
      <label>Email <small>(only for people who will sign in)</small><input name="email" type="email" autoComplete="off" defaultValue={v.email} placeholder="Leave empty for drivers, cleaners and others" /></label>
      <fieldset className="ap-type ap-wide"><legend>What kind of person?</legend>
        {[['teaching', 'Teaching staff', 'Faculty, lecturers, HODs'], ['non_teaching', 'Non-teaching staff', 'Drivers, cleaners, clerks, guards, lab staff'], ['none', 'Not an employee', 'An outside person who needs access']].map(([k, t, d]) => (
          <label key={k} className="ap-radio"><input type="radio" name="staffType" value={k} defaultChecked={(v.staffType ?? 'non_teaching') === k} /><span><b>{t}</b><small>{d}</small></span></label>))}
      </fieldset>
      <label>Role<select name="roleCode" required defaultValue={v.roleCode ?? initialRole ?? ''}><option value="" disabled>Choose a role</option>{roles.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</select></label>
      <label>Designation<input name="designation" list="ap-designations" maxLength={80} defaultValue={v.designation} placeholder="For example: Driver" /><datalist id="ap-designations">{DESIGNATIONS.map((d) => <option key={d} value={d} />)}</datalist></label>
      <label>Department<select name="departmentId" defaultValue={v.departmentId ?? ''}><option value="">Not in a department</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Joined on<input name="joinedOn" type="date" defaultValue={v.joinedOn} /></label>
      <label className="ap-check ap-wide"><input type="checkbox" name="sendInvite" defaultChecked={v.sendInvite === 'on'} /> Send a login invite to this email now</label>
      {state.duplicate && <label className="ap-check ap-wide ap-dup"><input type="checkbox" name="allowDuplicate" /> This is a different person with the same name and number. Add anyway.</label>}
      <div className="ap-wide"><button className="btn" type="submit" disabled={pending}><UserPlus size={16} aria-hidden="true" /> {pending ? 'Adding…' : 'Add person'}</button></div>
    </form>
  );
}
