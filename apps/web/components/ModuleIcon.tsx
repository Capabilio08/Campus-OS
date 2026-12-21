import {
  Award, Banknote, BarChart3, BedDouble, Bell, BookOpen, Briefcase, Building2, Bus, FileBarChart2, CalendarCheck, CalendarOff, ClipboardCheck,
  CreditCard, DoorOpen, FileText, FlaskConical, GraduationCap, Handshake, IndianRupee, Landmark, LifeBuoy, Library, Megaphone,
  MonitorPlay, Package, PartyPopper, Plug, Receipt, Scale, Target, TrendingUp, UserPlus, Users, Workflow, type LucideIcon,
} from 'lucide-react';

export const MODULE_ICONS: Record<string, LucideIcon> = {
  people: Users, notifications: Bell, approvals: Workflow, documents: FileText, communication: Megaphone, integrations: Plug,
  admissions: UserPlus, students: GraduationCap, portfolio: Award, 'student-services': LifeBuoy,
  academics: BookOpen, attendance: CalendarCheck, exams: ClipboardCheck, obe: Target, reports: FileBarChart2, lms: MonitorPlay, research: FlaskConical,
  finance: IndianRupee, fees: IndianRupee, expenses: Receipt, payments: CreditCard, accounts: Landmark, inventory: Package,
  hr: Briefcase, leave: CalendarOff, payroll: Banknote, appraisal: TrendingUp,
  transport: Bus, hostel: BedDouble, library: Library, 'front-desk': DoorOpen, events: PartyPopper,
  placements: Building2, alumni: Handshake, committees: Scale, analytics: BarChart3,
};

// One quiet tint per office, used only on the icon tile so the eye can group modules.
const TONES: Record<string, string> = {
  Administration: 'tone-indigo', 'Admissions and students': 'tone-teal', Academics: 'tone-violet', Finance: 'tone-amber',
  Staff: 'tone-rose', Campus: 'tone-green', 'Careers and community': 'tone-orange', Insights: 'tone-slate',
};

export function ModuleIcon({ id, area }: { id: string; area: string }) {
  const Icon = MODULE_ICONS[id] ?? FileText;
  return <span className={`micon ${TONES[area] ?? 'tone-slate'}`} aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>;
}
