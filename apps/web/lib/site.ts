// Set NEXT_PUBLIC_CONTACT_EMAIL in .env.local (and in your host's env) to enable the pilot button.
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '';

export function requestHref(): string {
  if (!CONTACT_EMAIL) return '#contact';
  const subject = encodeURIComponent('Capabilio CapOS pilot');
  return `mailto:${CONTACT_EMAIL}?subject=${subject}`;
}

export interface EntryEvent {
  id: string;
  label: string;
  outcomes: readonly string[];
}

// Illustration of how one entry reaches every office. Descriptions of product behaviour.
export const ENTRY_EVENTS: readonly EntryEvent[] = [
  {
    id: 'fee',
    label: 'Fee paid',
    outcomes: [
      'Receipt reaches the parent’s phone',
      'Hall ticket is released',
      'Hostel and transport dues clear',
      'The accounts ledger is posted',
      'The day book is up to date',
    ],
  },
  {
    id: 'admit',
    label: 'Student admitted',
    outcomes: [
      'Roll number is assigned',
      'The fee plan is applied',
      'Class and section are allotted',
      'The parent’s login is created',
      'A welcome message goes out',
    ],
  },
  {
    id: 'leave',
    label: 'Leave approved',
    outcomes: [
      'The timetable shows the substitute',
      'Payroll adjusts for the month',
      'Attendance reads as leave, not absent',
      'The department head is informed',
      'The leave balance updates',
    ],
  },
  {
    id: 'result',
    label: 'Results published',
    outcomes: [
      'Marks are locked in a permanent log',
      'Students and parents are notified',
      'Transcripts are ready to print',
      'The backlog list builds itself',
      'Accreditation figures update',
    ],
  },
];

export const HOURS_LOST = [
  {
    problem: 'Typing the same thing again',
    answer:
      'Admissions, accounts and the hostel each keep their own copy of a student. Here there is one record, and every office reads from it.',
  },
  {
    problem: 'Chasing a signature',
    answer:
      'Leave, certificates and purchases stop travelling by phone call and paper. They move through the approval chain you set, and the right person is reminded.',
  },
  {
    problem: 'Reconciling at month end',
    answer:
      'A payment and its ledger entry are the same event, so there is nothing to match up afterwards.',
  },
  {
    problem: 'Rebuilding the same report',
    answer:
      'NAAC, NBA and NIRF files draw on records you already keep, so IQAC stops copying numbers between spreadsheets.',
  },
] as const;

export const SWITCH_STEPS = [
  {
    title: 'Bring your records over',
    text: 'You export from ECAP. We map the columns and show you a sample to check before anything moves.',
  },
  {
    title: 'Start with the office that feels it most',
    text: 'Pick one area, such as fees or attendance, and run it on Capabilio while everything else stays as it is.',
  },
  {
    title: 'Switch office by office',
    text: 'When the numbers match what you already trust, the next office moves. Nobody loses a term.',
  },
] as const;
