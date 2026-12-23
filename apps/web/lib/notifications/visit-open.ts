import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { notify } from "./notify";
import { activeStudents, launchpadOpenAmong } from "./audiences";

export interface OpenedVisit {
  id: string;
  company: string;
  role: string;
  deadline: string | null;
  eligible_branches: string[] | null;
  website?: string | null;
  ctcOffered?: string | null;
  location?: string | null;
  driveDate?: string | null;
  eligibility?: string | null;
  skills?: readonly string[];
}

/** Pure. Builds the complete company-profile notification copy sent to eligible branch students. */
export function visitOpenCopy(
  company: string,
  role: string,
  deadline: string | null,
  canRegister: boolean,
  details?: Pick<OpenedVisit, "website" | "ctcOffered" | "location" | "driveDate" | "eligibility" | "skills">
): { title: string; body: string } {
  const parts: string[] = [`Role: ${role}`];
  if (details?.ctcOffered) parts.push(`Package: ${details.ctcOffered}`);
  if (details?.location) parts.push(`Location: ${details.location}`);
  if (details?.driveDate) parts.push(`Visit date: ${details.driveDate}`);
  if (deadline) parts.push(`Apply by: ${deadline}`);
  if (details?.website) parts.push(`Website: ${details.website}`);
  if (details?.skills && details.skills.length > 0) parts.push(`Skills: ${details.skills.join(", ")}`);
  if (details?.eligibility) parts.push(`Requirements: ${details.eligibility.slice(0, 260)}`);

  const action = canRegister
    ? "Open Launchpad to Accept (attend) or Decline."
    : "Open Launchpad once you reach final year to attend.";

  return {
    title: `${company} is visiting your campus`,
    body: `${parts.join(" · ")}. ${action}`,
  };
}

/**
 * Tells every eligible student of the college that a visit is open for registration, including the full company profile
 * (name, role, package, location, visit date, website, requirements) so students can accept (attend) or decline right away.
 */
export async function notifyVisitOpened(
  service: SupabaseClient<Database>,
  institutionId: string,
  visit: OpenedVisit,
  actorId: string
): Promise<number> {
  const everyone = await activeStudents(service, institutionId, visit.eligible_branches);
  if (everyone.length === 0) return 0;
  const open = await launchpadOpenAmong(service, everyone);
  const base = { type: "drive_open", actorId, institutionId, dedupeKey: `drive-open:${visit.id}` };
  const details = {
    website: visit.website,
    ctcOffered: visit.ctcOffered,
    location: visit.location,
    driveDate: visit.driveDate,
    eligibility: visit.eligibility,
    skills: visit.skills,
  };
  await notify(service, {
    ...base,
    ...visitOpenCopy(visit.company, visit.role, visit.deadline, true, details),
    userIds: everyone.filter((id) => open.has(id)),
    href: "/launchpad",
  });
  await notify(service, {
    ...base,
    ...visitOpenCopy(visit.company, visit.role, visit.deadline, false, details),
    userIds: everyone.filter((id) => !open.has(id)),
    href: "/launchpad",
  });
  return everyone.length;
}
