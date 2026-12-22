import { CALENDAR_ROLES, FACULTY_VIEW_ROLES, type OrgPermissionKey } from "./roles";

export interface OrgNavItem {
  label: string;
  href: string;
  /** other pages that live under this entry as tabs: the entry stays highlighted on them */
  alsoActiveFor?: string[];
}

export interface OrgNavGroup {
  label: string;
  items: OrgNavItem[];
}

interface Candidate extends OrgNavItem {
  /** null = every organisation member */
  needs: OrgPermissionKey | null;
  /** roles that see this page even without the permission */
  alsoRoles?: readonly string[];
  /** these roles never see the page, whatever else they hold */
  hideForRoles?: readonly string[];
  /** when set, only these roles see the page (needs: null would otherwise show it to everyone) */
  onlyRoles?: readonly string[];
  /** this page is a tab inside the entry that needs this permission: its own link is hidden for anyone who can open that entry */
  tabOf?: OrgPermissionKey;
}

// Grouped like the reference Institution OS (Visibility / Operations / Intelligence / Team). An item appears only
// when the member holds its permission; server routes and pages re-check regardless.
/** Plain faculty only read the college page and post nothing there, and their home is the staff portal. A HOD keeps both. */
const FACULTY_ONLY: readonly string[] = ["faculty"];
/** Faculty and HODs read and post in Pulse instead of the college page, which is the admin's to edit. */
const STAFF_ROLES: readonly string[] = ["faculty", "hod"];

/** Campus OS (ERP) modules: the college admin and leadership read them for now. */
const CAMPUS_ROLES: readonly string[] = ["principal", "vice_principal", "ceo", "director", "dean", "chairman"];

const GROUPS: { label: string; items: Candidate[] }[] = [
  {
    label: "Visibility",
    items: [
      { label: "Dashboard", href: "/org", needs: null, hideForRoles: FACULTY_ONLY },
      { label: "Pulse", href: "/org/pulse", needs: null, onlyRoles: STAFF_ROLES },
      { label: "College page", href: "/org/college", needs: null, hideForRoles: STAFF_ROLES },
    ],
  },
  {
    label: "Operations",
    items: [
      { label: "Students", href: "/org/students", needs: "students" },
      { label: "Materials", href: "/org/materials", needs: "classroom" },
      { label: "Projects", href: "/org/projects", needs: "classroom" },
      { label: "Company visits", href: "/org/placements", needs: "placements", tabOf: "placements" },
      { label: "Companies", href: "/org/companies", needs: "placements", alsoActiveFor: ["/org/placements"] },
      { label: "Curriculum", href: "/org/curriculum", needs: "curriculum", alsoActiveFor: ["/org/calendar"] },
      { label: "Academic calendar", href: "/org/calendar", needs: "page", alsoRoles: CALENDAR_ROLES, tabOf: "curriculum" },
      { label: "Team & access", href: "/org/team", needs: "members", alsoActiveFor: ["/org/chat"] },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { label: "Career intent", href: "/org/career", needs: "placements" },
      { label: "Faculty", href: "/org/faculty", needs: null, alsoRoles: FACULTY_VIEW_ROLES, onlyRoles: FACULTY_VIEW_ROLES },
      { label: "Insights", href: "/org/insights", needs: "insights" },
      { label: "Outcomes", href: "/org/outcomes", needs: "outcomes", alsoActiveFor: ["/org/integrity"] },
      { label: "Student progress", href: "/org/integrity", needs: "students", tabOf: "outcomes" },
    ],
  },
  {
    label: "Campus OS",
    items: [
      { label: "Admissions", href: "/org/campus/admissions", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "Student records", href: "/org/campus/students", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "Academics", href: "/org/campus/academics", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "Attendance", href: "/org/campus/attendance", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "Results", href: "/org/campus/results", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "Finance", href: "/org/campus/finance", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "Staff & HR", href: "/org/campus/staff", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "Transport", href: "/org/campus/transport", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "Hostel", href: "/org/campus/hostel", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "Library", href: "/org/campus/library", needs: null, onlyRoles: CAMPUS_ROLES },
      { label: "ERP placements", href: "/org/campus/placements", needs: null, onlyRoles: CAMPUS_ROLES },
    ],
  },
  { label: "Collaboration", items: [{ label: "Team chat", href: "/org/chat", needs: "chat", tabOf: "members" }] },
];

export function orgNavGroupsFor(permissions: ReadonlySet<OrgPermissionKey>, role?: string | null): OrgNavGroup[] {
  return GROUPS.map((g) => ({
    label: g.label,
    items: g.items
      .filter((i) => !(role && i.hideForRoles?.includes(role)))
      .filter((i) => !i.onlyRoles || Boolean(role && i.onlyRoles.includes(role)))
      .filter((i) => (i.needs === null || permissions.has(i.needs) || Boolean(role && i.alsoRoles?.includes(role))) && !(i.tabOf && permissions.has(i.tabOf)))
      .map(({ label, href, alsoActiveFor }) => (alsoActiveFor ? { label, href, alsoActiveFor } : { label, href })),
  })).filter((g) => g.items.length > 0);
}

/** Flat list (used by tests). */
export function orgNavFor(permissions: ReadonlySet<OrgPermissionKey>, role?: string | null): OrgNavItem[] {
  return orgNavGroupsFor(permissions, role).flatMap((g) => g.items);
}

export const ROLE_LABEL: Record<string, string> = {
  faculty: "Faculty",
  hod: "Head of Department",
  principal: "Principal",
  vice_principal: "Vice Principal",
  tpo: "Training & Placement Officer",
  company_admin: "Company admin",
  ceo: "CEO / Managing Director",
  director: "Director",
  dean: "Dean",
  chairman: "Chairman",
};
