'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { usePathname } from 'next/navigation';
import type { ModulePage } from '../lib/modules';
import { ModuleIcon } from './ModuleIcon';

/** The pages inside one module. Pages that are not built yet are listed, but not clickable. */
export function ModuleSidebar({ id, area, name, pages }: { id: string; area: string; name: string; pages: ModulePage[] }) {
  const pathname = usePathname();
  // The most specific built page that matches wins, so /admissions/new highlights "New application", not "Overview".
  const built = pages.filter((p) => p.href);
  const current = built
    .filter((p) => pathname === p.href || (p.href !== built[0]?.href && pathname.startsWith(`${p.href}/`)))
    .sort((a, b) => (b.href?.length ?? 0) - (a.href?.length ?? 0))[0]?.href
    ?? (built[0] && pathname.startsWith(built[0].href!) ? built[0].href : undefined);
  const soon = pages.filter((p) => !p.href);
  const ready = pages.filter((p) => p.href);
  return (
    <nav className="mod-side" aria-label={`${name} pages`}>
      <Link href="/app" className="mod-back"><ArrowLeft size={15} strokeWidth={2.2} aria-hidden="true" />All modules</Link>
      <div className="mod-title">
        <ModuleIcon id={id} area={area} />
        <div><h2>{name}</h2><span>{area}</span></div>
      </div>
      <ul>
        {ready.map((p, i) => (
          <li key={p.label} className={p.group && p.group !== ready[i - 1]?.group ? 'mod-group' : undefined}>
            {p.group && p.group !== ready[i - 1]?.group && <span className="mod-group-h">{p.group}</span>}
            <Link href={p.href!} className={p.href === current ? 'active' : undefined} aria-current={p.href === current ? 'page' : undefined}>{p.label}</Link>
          </li>
        ))}
      </ul>
      {soon.length > 0 && (
        <>
          <p className="mod-soon-h">Coming soon</p>
          <ul>{soon.map((p) => <li key={p.label}><span className="planned-page">{p.label}</span></li>)}</ul>
        </>
      )}
    </nav>
  );
}
