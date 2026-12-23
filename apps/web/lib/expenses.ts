export const CATEGORY_LABEL: Record<string, string> = {
  salary: 'Salaries', equipment: 'Equipment', renovation: 'Campus renovation', maintenance: 'Maintenance', utilities: 'Utilities',
  supplies: 'Supplies', events: 'Events', travel: 'Travel', other: 'Other',
};
export const STATUS_LABEL: Record<string, { label: string; tone: string }> = {
  draft: { label: 'Draft', tone: 'idle' }, submitted: { label: 'Waiting for approval', tone: 'warn' }, finance_approved: { label: 'Waiting for Principal', tone: 'warn' }, approved: { label: 'Approved, to pay', tone: 'info' },
  rejected: { label: 'Rejected', tone: 'bad' }, paid: { label: 'Paid', tone: 'good' }, cancelled: { label: 'Cancelled', tone: 'idle' },
};
export const METHOD_LABEL: Record<string, string> = { bank_transfer: 'Bank transfer', upi: 'UPI', cheque: 'Cheque', cash: 'Cash' };
export const EVENT_LABEL: Record<string, string> = {
  created: 'Raised', edited: 'Edited', submitted: 'Sent for approval', first_approved: 'Approved by Finance', approved: 'Approved', rejected: 'Rejected', returned: 'Returned for changes', paid: 'Payment released', cancelled: 'Cancelled', file_added: 'File added',
};
export interface Row { id: string; expenseNo: string; title: string; category: string; department: string | null; vendor: string | null; status: string; estimated: number; approved: number | null; paid: number | null; paidOn: string | null; requestedBy: string; createdAt: string; quotations: number; bills: number }
/** The figure an expense counts for: what was paid, else what was approved, else the estimate. */
export const amountOf = (r: Pick<Row, 'estimated' | 'approved' | 'paid'>): number => r.paid ?? r.approved ?? r.estimated;

/** The request body for creating or editing an expense, read from a submitted form. */
export const expenseBody = (f: FormData) => ({
  title: String(f.get('title') ?? ''), category: String(f.get('category') ?? ''), departmentId: String(f.get('departmentId') ?? ''), vendorId: String(f.get('vendorId') ?? ''), vendor: String(f.get('vendor') ?? ''),
  description: String(f.get('description') ?? ''), neededBy: String(f.get('neededBy') ?? ''), estimatedAmount: String(f.get('estimatedAmount') ?? ''),
});

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (m: string): string => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const RUN_STATUS: Record<string, { label: string; tone: string }> = { draft: { label: 'Being prepared', tone: 'info' }, in_review: { label: 'Waiting for Principal', tone: 'warn' }, approved: { label: 'Approved, to pay', tone: 'info' }, paid: { label: 'Paid', tone: 'good' } };
