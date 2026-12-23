import Link from 'next/link';
import { Logo } from '../../components/Logo';
import { redirect } from 'next/navigation';
import { api } from '../../lib/api';
import { createClient } from '../../lib/supabase/server';
import { GlobalSearch } from '../../components/GlobalSearch';
import { AppRail, type RailItem } from '../../components/AppRail';
import { TopTabs } from '../../components/TopTabs';
import { PrefsApplier } from '../../components/PrefsApplier';
import type { Prefs } from '../../components/AppearanceForm';
import { getScope } from '../../lib/access';
import { Bell, type Notice } from '../../components/Bell';
import { Settings } from 'lucide-react';
import { modulesFor } from '../../lib/modules';
import { signOut } from '../login/actions';

const SHORT: Record<string, string> = { people: 'People', notifications: 'Notices', documents: 'Documents', admissions: 'Admissions', students: 'Students', academics: 'Academics', reports: 'Reports', attendance: 'Attendance', exams: 'Results', finance: 'Finance', hr: 'Faculty', transport: 'Transport', hostel: 'Hostel', library: 'Library', placements: 'Placements' };
// Management sees every module it may open; teachers and heads of department get the focused set below.

interface College { collegeId: string; collegeName: string; roleCode: string }

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect('/login');
  const me = await api<{ colleges: College[] }>('/v1/me');
  const college = me.data?.colleges[0];
  const [access, prefsRes, noticesRes] = college ? await Promise.all([
    getScope(college.collegeId),
    api<Prefs>('/v1/me/preferences', { collegeId: college.collegeId }),
    api<Notice[]>('/v1/notifications', { collegeId: college.collegeId }),
  ]) : [null, null, null];
  const prefs = prefsRes?.data ?? null;
  const notices = noticesRes?.data ?? [];
  const can = (...codes: string[]) => codes.some((c) => access?.permissions.has(c));
  const teacherOnly = !!access?.scoped && college?.roleCode !== 'hod';
  const isHod = college?.roleCode === 'hod';
  const isStudent = college?.roleCode === 'student';
  const everything = !teacherOnly && !isHod;
  const moduleItems: RailItem[] = everything && access
    ? modulesFor(access.permissions).map((m) => ({ key: m.id, label: SHORT[m.id] ?? m.name, href: m.href, icon: m.id, also: m.paths }))
    : [];
  const focused: RailItem[] = [
    ...(can('students.read') ? [{ key: 'students', label: access?.scoped ? 'My students' : 'Students', href: '/app/students', icon: 'students' }] : []),
    ...(can('acad.read') ? [{ key: 'acad', label: access?.scoped ? 'Teaching' : 'Academics', href: '/app/academics', icon: 'academics' }] : []),
    ...(can('attendance.read', 'attendance.manage') ? [{ key: 'att', label: 'Attendance', href: teacherOnly ? '/app/attendance/mine' : '/app/attendance', icon: 'attendance' }] : []),
    ...(can('exams.read') ? [{ key: 'exams', label: teacherOnly ? 'Marks' : 'Results', href: teacherOnly ? '/app/exams/marks' : '/app/exams', icon: 'exams' }] : []),
  ];
  const spend: RailItem[] = can('expenses.request') ? [{ key: 'exp', label: 'Expenses', href: '/app/expenses', icon: 'expenses' }] : [];
  // A student sees their own record only: profile, attendance, marks, Capabilio score, fees and payments.
  const studentRail: RailItem[] = [
    { key: 'p-me', label: 'Profile', href: '/app/portal', icon: 'students' },
    { key: 'p-att', label: 'Attendance', href: '/app/portal/attendance', icon: 'attendance' },
    { key: 'p-marks', label: 'Marks', href: '/app/portal/marks', icon: 'exams' },
    { key: 'p-cap', label: 'Capabilio', href: '/app/portal/performance', icon: 'performance' },
    { key: 'p-fees', label: 'Fees', href: '/app/portal/fees', icon: 'fees' },
  ];
  const railItems: RailItem[] = isStudent ? studentRail : college && !everything ? [
    { key: 'home', label: 'Home', href: '/app', icon: 'home' },
    ...(isHod && can('workload.assign') ? [{ key: 'dept', label: 'Department', href: '/app/department', icon: 'department' }] : []),
    ...focused, ...spend,
    { key: 'me', label: 'Profile', href: '/app/me', icon: 'profile' },
    { key: 'set', label: 'Settings', href: '/app/settings', icon: 'settings' },
  ] : [];
  const tabs = college && everything ? [
    { key: 'home', label: 'Home', href: '/app', icon: 'home' },
    ...(can('attendance.read', 'payments.read', 'exams.read', 'library.read', 'hostel.read', 'transport.read', 'placements.read') ? [{ key: 'dash', label: 'Dashboard', href: '/app/dashboard', icon: 'dashboard' }] : []),
    ...moduleItems,
  ] : [];

  return (
    <div className="shell">
      {prefs && <PrefsApplier prefs={prefs} />}
      <header className="topbar">
        <Logo />
        <div className="topbar-college">
          {college ? <><strong>{college.collegeName}</strong><span>{college.roleCode.replaceAll('_', ' ')}</span></> : <span>No college linked</span>}
        </div>
        {college && !isStudent && <GlobalSearch />}
        <Link href={isStudent ? '/app/portal' : '/app/me'} className="topbar-user topbar-me" title="My profile">{data.user.email}</Link>
        {college && !isStudent && <Bell initial={notices} />}
        {college && !isStudent && <Link href="/app/settings" className="icon-btn" aria-label="Settings" title="Settings"><Settings size={19} aria-hidden="true" /></Link>}
        <form action={signOut}><button className="btn small" type="submit">Sign out</button></form>
      </header>
      {tabs.length > 0 && <TopTabs items={tabs} />}
      <div className="shell-body">{railItems.length > 0 && <AppRail items={railItems} />}<main className="shell-main">{children}</main></div>
    </div>
  );
}
