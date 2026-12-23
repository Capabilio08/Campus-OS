export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export const dash = (v: unknown) => (v === null || v === undefined || v === '' ? '-' : String(v));
export const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');
export const ROLE_LABEL: Record<string, string> = {
  principal_admin: 'Principal', hod: 'Head of department', faculty: 'Faculty', pe_coordinator: 'Physical activity coordinator',
  registrar: 'Registrar', accountant: 'Accounts', office_staff: 'Office staff', lab_assistant: 'Lab assistant', librarian: 'Librarian', clerk: 'Clerk', staff: 'Staff',
};
/** Rupees in lakh and crore, for big-number cards: ₹10.17 Cr, ₹89.5 L, ₹4,500. */
export const inrShort = (n: number) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)} L` : inr(n));
