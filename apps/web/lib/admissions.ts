// Mirrors the API's rules so the screen only offers moves the API will accept. The API is the authority.
export const STATUS_TEXT: Record<string, string> = {
  submitted: 'Submitted', verified: 'Verified', rejected: 'Rejected', offered: 'Offered', waitlisted: 'Waitlisted',
  accepted: 'Accepted', declined: 'Declined', enrolled: 'Enrolled', withdrawn: 'Withdrawn',
};

export const MOVES: Record<string, { to: string; label: string; needsNote?: boolean }[]> = {
  submitted: [{ to: 'verified', label: 'Mark documents verified' }, { to: 'rejected', label: 'Reject', needsNote: true }, { to: 'withdrawn', label: 'Withdraw' }],
  verified: [{ to: 'rejected', label: 'Reject', needsNote: true }, { to: 'withdrawn', label: 'Withdraw' }],
  offered: [{ to: 'accepted', label: 'Student accepted the offer' }, { to: 'declined', label: 'Student declined', needsNote: true }, { to: 'withdrawn', label: 'Withdraw' }],
  waitlisted: [{ to: 'withdrawn', label: 'Withdraw' }],
  accepted: [{ to: 'withdrawn', label: 'Withdraw' }],
};

export interface Program { id: string; code: string; name: string; duration_years: number; degree_name?: string | null; stream?: string | null }

/** Option text for a program: the branch/stream when it has one, else code · name. */
export const programLabel = (p: Program): string => p.stream ?? `${p.code} · ${p.name}`;

/** Programs grouped by degree, for <optgroup> dropdowns. */
export function groupByDegree(programs: Program[]): [string, Program[]][] {
  const groups = new Map<string, Program[]>();
  for (const p of programs) groups.set(p.degree_name ?? 'Other', [...(groups.get(p.degree_name ?? 'Other') ?? []), p]);
  return [...groups];
}
export interface Year { id: string; label: string; starts_on: string; ends_on: string }
export interface ApplicationRow {
  id: string; application_no: string; applicant_name: string; email: string | null; phone: string | null;
  score: string | null; merit_rank: number | null; status: string; program_code: string; year_label: string;
}
