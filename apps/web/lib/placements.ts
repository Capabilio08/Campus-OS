export const STATUS_LABEL: Record<string, string> = { planned: 'Planned', registration_open: 'Registration open', ongoing: 'Ongoing', completed: 'Completed', cancelled: 'Cancelled' };
export const STATUS_TONE: Record<string, 'info' | 'warn' | 'good' | 'bad' | undefined> = { planned: undefined, registration_open: 'info', ongoing: 'warn', completed: 'good', cancelled: 'bad' };
export const TYPE_LABEL: Record<string, string> = { job: 'Full-time job', internship: 'Internship', competition: 'Competition', referral: 'Referral' };

/** What to show as the package: the company's own words if given, else the number. */
export const packageOf = (x: { package_text: string | null; ctc_lpa: number | null }): string => x.package_text ?? (x.ctc_lpa != null ? `₹${x.ctc_lpa} LPA` : 'Package to be shared');

/** The same fields the college sees on capabilio.online, so a visit reads the same in both places. */
export interface Visit {
  id: string; company: string; website: string | null; sector: string | null; city: string | null; role: string; ctc_lpa: number | null; package_text: string | null; visit_type: string;
  venue: string | null; registration_closes: string | null; eligible_branches: string[]; skills: string[]; eligibility: string | null; drive_on: string | null; min_cgpa: number; status: string;
}
