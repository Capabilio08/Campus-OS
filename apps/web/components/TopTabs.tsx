'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, LayoutDashboard, type LucideIcon } from 'lucide-react';
import { MODULE_ICONS } from './ModuleIcon';

export interface TabItem { key: string; label: string; href: string; icon: string; also?: readonly string[] }
const ICONS: Record<string, LucideIcon> = { home: Home, dashboard: LayoutDashboard, ...MODULE_ICONS };

/** The management navigation: one tab per module, in a scrolling strip under the header. */
export function TopTabs({ items }: { items: TabItem[] }) {
  const path = usePathname();
  const isOn = (i: TabItem) => (i.href === '/app' ? path === '/app' : [i.href, ...(i.also ?? [])].some((h) => path === h || path.startsWith(`${h}/`)));
  return (
    <nav className="top-tabs" aria-label="Modules">
      <ul>{items.map((i) => { const Icon = ICONS[i.icon] ?? Home; const on = isOn(i);
        return <li key={i.key}><Link href={i.href} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined}><Icon size={16} strokeWidth={1.9} aria-hidden="true" />{i.label}</Link></li>; })}</ul>
    </nav>
  );
}
