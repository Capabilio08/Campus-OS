'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MODULE_ICONS } from './ModuleIcon';
import { Building2, BookOpen, CalendarCheck, ClipboardCheck, GraduationCap, Home, LayoutDashboard, IndianRupee, Settings, TrendingUp, UserRound, type LucideIcon } from 'lucide-react';

export interface RailItem { key: string; label: string; href: string; icon: string }
const ICONS: Record<string, LucideIcon> = { home: Home, dashboard: LayoutDashboard, students: GraduationCap, academics: BookOpen, attendance: CalendarCheck, exams: ClipboardCheck, profile: UserRound, settings: Settings, department: Building2, performance: TrendingUp, fees: IndianRupee };

/** The main navigation down the left edge. It shows only what the signed-in person may open. */
export function AppRail({ items }: { items: RailItem[] }) {
  const path = usePathname();
  const isOn = (i: RailItem) => (i.href === '/app' ? path === '/app' : path === i.href || path.startsWith(`${i.href}/`));
  const bottomIcons = ['profile', 'settings']; const main = items.filter((i) => !bottomIcons.includes(i.icon)); const bottom = items.filter((i) => bottomIcons.includes(i.icon));
  const link = (i: RailItem) => {
    const Icon = ICONS[i.icon] ?? MODULE_ICONS[i.icon] ?? Home;
    return <li key={i.key}><Link href={i.href} className={isOn(i) ? 'rail-i on' : 'rail-i'} aria-current={isOn(i) ? 'page' : undefined}><Icon size={22} strokeWidth={1.9} aria-hidden="true" /><span>{i.label}</span></Link></li>;
  };
  return (
    <nav className="app-rail" aria-label="Main">
      <ul className="rail-main">{main.map(link)}</ul>
      {bottom.length > 0 && <ul className="rail-bottom">{bottom.map(link)}</ul>}
    </nav>
  );
}
