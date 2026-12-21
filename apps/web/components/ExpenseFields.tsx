import { CATEGORY_LABEL } from '../lib/expenses';

export interface Values { title?: string; category?: string; departmentId?: string | null; vendorId?: string | null; vendor?: string | null; description?: string | null; neededBy?: string | null; estimated?: number }

/** The fields of an expense, shared by the new-expense page and the edit form. */
export function ExpenseFields({ v = {}, departments, vendors = [] }: { v?: Values; departments: { id: string; name: string }[]; vendors?: { id: string; name: string }[] }) {
  return (
    <div className="ex-fields">
      <label className="wide">What is it for?<input name="title" required minLength={3} maxLength={160} defaultValue={v.title} placeholder="For example: Projector for lab 4" /></label>
      <label>Category<select name="category" required defaultValue={v.category ?? ''}><option value="" disabled>Choose</option>{Object.entries(CATEGORY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Department<select name="departmentId" defaultValue={v.departmentId ?? ''}><option value="">Not for one department</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Estimated amount (₹)<input name="estimatedAmount" type="number" required min={1} step="0.01" defaultValue={v.estimated} inputMode="decimal" /></label>
      <label>Vendor from the directory<select name="vendorId" defaultValue={v.vendorId ?? ''}><option value="">Not in the directory</option>{vendors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Or type a vendor or payee<input name="vendor" maxLength={160} defaultValue={v.vendorId ? '' : (v.vendor ?? '')} placeholder="Used when not in the directory" /></label>
      <label>Needed by<input name="neededBy" type="date" defaultValue={v.neededBy ?? ''} /></label>
      <label className="wide">Details<textarea name="description" rows={3} maxLength={2000} defaultValue={v.description ?? ''} placeholder="What will be bought or done, and why." /></label>
    </div>
  );
}
