export const INKS = ["#4361ee", "#ff5701", "#0f9d8a", "#8a6cff", "#d6336c", "#b7791f", "#2b7fc4", "#3f8f4a", "#7a5230"];
export const ink = (s: string) => INKS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % INKS.length];
export const initials = (name: string) => name.split(" ").map((w) => w[0]).slice(0, 2).join("");
/** "platform.members_write" belongs to the area "Platform". */
export const areaOf = (code: string) => code.split(".")[0];
export const areaName = (a: string) => ({ acad: "Academics", hr: "Staff and HR", platform: "People and settings", portal: "Student portal", profile: "Profile", workflow: "Workflows", workload: "Workload", payroll: "Payroll" }[a] ?? a.replace(/^./, (c) => c.toUpperCase()));

const when = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export interface LogRow { action: string; data: Record<string, unknown> | null; created_at: Date; actor: string | null }
export function sentence(e: LogRow): { text: string; by: string; when: string } {
  const d = e.data ?? {};
  const who = String(d.userName ?? "Someone"), role = String(d.roleName ?? "a role");
  const count = (k: string) => (Array.isArray(d[k]) ? (d[k] as unknown[]).length : 0);
  const text: Record<string, string> = {
    "role.assigned": `${who} was given the ${role} role${d.movedFrom ? `, moved from ${d.movedFrom}` : ""}`,
    "role.removed": `${role} was removed from ${who}`,
    "role.created": `The ${role} role was created`,
    "role.renamed": `The ${d.from} role was renamed to ${role}`,
    "role.permissions": `Permissions of ${role} changed: ${count("added")} added, ${count("removed")} removed`,
    "role.deleted": `The ${role} role was deleted${d.moved ? `, ${d.moved} people moved` : ""}`,
    "login.suspended": `${who}'s login was suspended`,
    "login.restored": `${who}'s login was restored`,
    "member.invite": "A person was invited",
    "person.add": "A person was added",
    "person.roles": "A person's roles were changed",
    bootstrap: "The college was set up",
  };
  return { text: text[e.action] ?? e.action.replace(/[._]/g, " "), by: e.actor ?? "System", when: when(e.created_at) };
}
