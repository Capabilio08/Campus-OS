import Link from "next/link";
import { Eye, Lock, PenLine } from "lucide-react";
import { areaName, areaOf, ink } from "./people-shared";

export interface MapRole { id: string; code: string; name: string; people: number; perms: string[] }
export interface MapPermission { code: string; description: string }

const isView = (code: string) => /[._]read$/.test(code);
/** "change" if the role holds anything beyond reading in this area. */
const level = (mine: string[]) => (mine.length === 0 ? "none" : mine.every(isView) ? "view" : "change");
const LEVEL = {
  change: { label: "Can make changes", Icon: PenLine },
  view: { label: "Can only view", Icon: Eye },
  none: { label: "No access", Icon: Lock },
} as const;

export function AccessMap({ roles, perms, role, area }: { roles: MapRole[]; perms: MapPermission[]; role?: string; area?: string }) {
  const areas = [...new Set(perms.map((p) => areaOf(p.code)))].sort((a, b) => areaName(a).localeCompare(areaName(b)));
  const byArea = area && areas.includes(area) ? area : undefined;
  const chosen = roles.find((r) => r.id === role) ?? roles[0];
  if (!chosen) return null;
  const link = (q: string) => `/org/campus/people?v=roles&${q}#access`;
  const what = (r: MapRole, a: string) => r.perms.filter((c) => areaOf(c) === a);
  return (
    <section id="access" className="am">
      <header>
        <h2>Who can do what</h2>
        <nav aria-label="Look at access by" className="am-switch">
          <Link href={link(`pick=${chosen.id}`)} className={byArea ? undefined : "on"}>By role</Link>
          <Link href={link(`area=${byArea ?? areas[0]}`)} className={byArea ? "on" : undefined}>By area</Link>
        </nav>
      </header>
      <nav aria-label={byArea ? "Choose an area" : "Choose a role"} className="am-pick">
        {byArea
          ? areas.map((a) => <Link key={a} href={link(`area=${a}`)} className={a === byArea ? "sd-chip on" : "sd-chip"}>{areaName(a)}</Link>)
          : roles.map((r) => <Link key={r.id} href={link(`pick=${r.id}`)} className={r.id === chosen.id ? "sd-chip on" : "sd-chip"}>{r.name} <small>{r.people}</small></Link>)}
      </nav>

      {byArea ? (
        <div className="grid gap-3 lg:grid-cols-3">
          {(["change", "view", "none"] as const).map((l) => {
            const list = roles.filter((r) => level(what(r, byArea)) === l);
            const { label, Icon } = LEVEL[l];
            return (
              <div key={l} className={`am-col am-${l}`}>
                <h3><Icon size={16} aria-hidden /> {label} <small>{list.length}</small></h3>
                {list.length === 0 ? <p>No role.</p> : list.map((r) => <Link key={r.id} href={`/org/campus/people/roles/${r.id}`}><i style={{ background: ink(r.code) }} />{r.name}<small>{r.people} people</small></Link>)}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <p className="am-say">
            <b>{chosen.name}</b> ({chosen.people} people) can make changes in <b>{areas.filter((a) => level(what(chosen, a)) === "change").length}</b> areas,
            only view <b>{areas.filter((a) => level(what(chosen, a)) === "view").length}</b>, and has no access to <b>{areas.filter((a) => level(what(chosen, a)) === "none").length}</b>.{" "}
            <Link href={`/org/campus/people/roles/${chosen.id}`}>Change this role</Link>
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[...areas].sort((a, b) => ["change", "view", "none"].indexOf(level(what(chosen, a))) - ["change", "view", "none"].indexOf(level(what(chosen, b)))).map((a) => {
              const mine = what(chosen, a);
              const l = level(mine);
              const { label, Icon } = LEVEL[l];
              return (
                <div key={a} className={`am-tile am-${l}`}>
                  <span><Icon size={14} aria-hidden /> {label}</span>
                  <h3>{areaName(a)}</h3>
                  {mine.length > 0 && <ul>{mine.map((c) => <li key={c}>{perms.find((p) => p.code === c)?.description ?? c}</li>)}</ul>}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
