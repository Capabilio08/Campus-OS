// Spec roles -> app_role. One role per person per institution (UNIQUE(user_id, institution_id)).
export type OrgKind = "student" | "staff" | "admin" | "tpo" | "company" | "leader";

const KIND_BY_ROLE: Record<string, OrgKind> = {
  student: "student",
  faculty: "staff",
  hod: "staff",
  principal: "admin",
  vice_principal: "admin",
  tpo: "tpo",
  company_admin: "company",
  // leadership: see how the college is doing, change nothing
  ceo: "leader",
  director: "leader",
  dean: "leader",
  chairman: "leader",
};

export function kindOf(role: string): OrgKind | null {
  return KIND_BY_ROLE[role] ?? null;
}

// ---------------------------------------------------------------------------------------------------------
// Permission sets. A member's role gives a default set; the admin can grant a custom set per person.
// Admin roles (principal / vice principal) always hold everything. Mirrors SQL org_effective_permissions().
// ---------------------------------------------------------------------------------------------------------
export const ORG_PERMISSIONS = [
  { key: "students", label: "Students", hint: "See the college's student roster" },
  { key: "classroom", label: "Classroom", hint: "Share materials, run projects and grade groups" },
  { key: "posts", label: "Posts", hint: "Publish events and announcements" },
  { key: "page", label: "College page", hint: "Edit the logo, cover, about and details" },
  { key: "placements", label: "Company visits", hint: "Record company visits, review applicants, confirm placements" },
  { key: "outcomes", label: "Outcomes", hint: "See placement results and export them" },
  { key: "insights", label: "Insights", hint: "See aggregate cohort insights" },
  { key: "members", label: "Team & access", hint: "Invite staff, share student links, change permissions" },
  { key: "curriculum", label: "Curriculum", hint: "Manage subjects and skill mapping" },
  { key: "chat", label: "Team chat", hint: "Use the staff chat" },
] as const;

export type OrgPermissionKey = (typeof ORG_PERMISSIONS)[number]["key"];
export const ALL_PERMISSION_KEYS: readonly OrgPermissionKey[] = ORG_PERMISSIONS.map((p) => p.key);

export const ROLE_DEFAULTS: Record<OrgKind, readonly OrgPermissionKey[]> = {
  admin: ALL_PERMISSION_KEYS,
  staff: ["students", "classroom", "posts", "chat"],
  tpo: ["placements", "outcomes", "insights", "chat"],
  student: [],
  // companies have their own workspace (/company); only the page and posts permissions apply, so they can edit their public page and post updates
  company: ["page", "posts"],
  // read-only: the roster, aggregate insights and placement outcomes
  leader: ["students", "insights", "outcomes"],
};

const isPermissionKey = (v: string): v is OrgPermissionKey => (ALL_PERMISSION_KEYS as readonly string[]).includes(v);

/** `custom` = the membership's stored permissions (null = role default). Admin roles ignore it. */
export function effectivePermissions(role: string, custom: readonly string[] | null | undefined): ReadonlySet<OrgPermissionKey> {
  const kind = kindOf(role);
  if (!kind) return new Set();
  if (kind === "admin") return new Set(ALL_PERMISSION_KEYS);
  if (custom) return new Set(custom.filter(isPermissionKey));
  return new Set(ROLE_DEFAULTS[kind]);
}

/** Roles an admin may invite. Principal stays operator-approved (it is the account owner). */
export const INVITABLE_ROLES = [
  { role: "faculty", label: "Faculty" },
  { role: "hod", label: "Head of Department" },
  { role: "tpo", label: "Training & Placement Officer" },
  { role: "vice_principal", label: "Vice Principal (full access)" },
  { role: "dean", label: "Dean (view only)" },
  { role: "director", label: "Director (view only)" },
  { role: "ceo", label: "CEO / Managing Director (view only)" },
  { role: "chairman", label: "Chairman (view only)" },
] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number]["role"];

/** Roles an admin may approve in-app when someone registers with the college's name. */
export const IN_APP_APPROVABLE_ROLES = ["faculty", "hod", "tpo"] as const;

// Actions -> the permission that gates them. Student actions are role-only (kind === "student").
const ACTION_PERMISSION = {
  createProject: "classroom",
  uploadMaterial: "classroom",
  gradeProject: "classroom",
  publishPost: "posts",
  manageProfile: "page",
  manageCalendar: "page",
  approveMembers: "members",
  postPlacement: "placements",
  viewInsights: "insights",
  viewOutcomes: "outcomes",
  viewRoster: "students",
  manageCurriculum: "curriculum",
  useChat: "chat",
} as const satisfies Record<string, OrgPermissionKey>;

const STUDENT_ACTIONS = ["joinGroup", "applyToDrive"] as const;

export type Permission = keyof typeof ACTION_PERMISSION | (typeof STUDENT_ACTIONS)[number];

export interface PermissionSubject {
  kind: OrgKind | null;
  permissions: ReadonlySet<OrgPermissionKey>;
  /** the member's role (for the few actions a role holds by itself); an OrgContext carries it */
  role?: string | null;
}

/**
 * Roles that may set when each semester starts, besides admins and anyone an admin granted "College page". Stored permissions are checked by the
 * database against a fixed list, so this is a rule on the role and not a new permission. An HOD is further confined to their own branch (branch-scope.ts).
 */
export const CALENDAR_ROLES: readonly string[] = ["hod"];

export function can(subject: PermissionSubject | null, action: Permission): boolean {
  if (!subject || !subject.kind) return false;
  if ((STUDENT_ACTIONS as readonly string[]).includes(action)) return subject.kind === "student";
  if (subject.kind === "student") return false;
  if (action === "manageCalendar" && subject.kind === "staff" && CALENDAR_ROLES.includes(subject.role ?? "")) return true;
  // college announcements and events are posted by the HOD and admins; faculty share insights from Pulse instead, whatever was ticked for them
  if (action === "publishPost" && subject.role === "faculty") return false;
  return subject.permissions.has(ACTION_PERMISSION[action as keyof typeof ACTION_PERMISSION]);
}

/** Roles that may see how faculty are doing (subject checks, learning progress). A HOD sees their own branch only; the rest see the whole college. A rule on the role, not a stored permission. */
export const FACULTY_VIEW_ROLES: readonly string[] = ["hod", "principal", "vice_principal", "ceo", "director", "dean", "chairman"];
export const canViewFaculty = (role: string | null | undefined): boolean => FACULTY_VIEW_ROLES.includes(role ?? "");

/**
 * Who may see an individual staff member's check scores, learning progress and status. A HOD is also a staff member under the same learning
 * workflow: they assign subjects and decide on mentoring, but see only department totals, never a named person's development report.
 */
export const FACULTY_INDIVIDUAL_ROLES: readonly string[] = ["principal", "vice_principal", "ceo", "director", "dean", "chairman"];
export const canViewIndividualFaculty = (role: string | null | undefined): boolean => FACULTY_INDIVIDUAL_ROLES.includes(role ?? "");

/** Where "College workspace" in the staff portal goes. Plain faculty have no Home there (it sends them back to the portal), so they open at Students. */
export const workspaceHref = (role: string | null | undefined): string => (role === "faculty" ? "/org/students" : "/org");

/** Where a signed-in user of this role lands after login. null = no workspace built for the role. */
export function landingFor(role: string): string | null {
  const kind = kindOf(role);
  if (kind === "student") return "/assessment";
  if (kind === "company") return "/company";
  if (kind === "leader") return "/org/faculty";
  // faculty and HODs work in the staff portal; the college workspace is one click away
  if (role === "faculty" || role === "hod") return "/staff";
  return kind ? "/org" : null;
}
