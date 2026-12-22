import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { attendanceSheet, DAY_NAMES } from "@/lib/campus/teaching";
import { isoWeekday, istNow, istToday } from "@/lib/campus/teaching-time";
import { AttendanceSheet } from "@/components/campus/AttendanceSheet";
import "@/components/campus/campus.css";

const WEEK_BACK = 7;
const dayBack = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** One class: its students, and the attendance sheet for a day and period it is timetabled. */
export default async function ClassPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string; period?: string }> }) {
  const me = await currentPerson();
  if (me.kind !== "staff" || !me.platformId) redirect("/me");
  const { id } = await params, sp = await searchParams;
  const [own] = await campusQueryParams<{ ok: boolean }>(
    `select true ok from acad.offerings o where o.id=$1 and o.college_id=$2 and (o.faculty_id=$3 or exists (select 1 from acad.substitutions s where s.offering_id=o.id and s.substitute_faculty_id=$3))`, [id, me.collegeId, me.platformId]);
  if (!own) notFound();

  const today = istToday(), now = istNow();
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date <= today && sp.date >= dayBack(today, WEEK_BACK) ? sp.date : today;
  const slots = await campusQueryParams<{ weekday: number; period: number; starts: string | null; ends: string | null }>(
    "select t.weekday, t.period, to_char(p.starts_at,'HH24:MI') starts, to_char(p.ends_at,'HH24:MI') ends from acad.timetable_slots t left join acad.periods p on p.college_id=t.college_id and p.period=t.period where t.offering_id=$1 order by t.weekday, t.period", [id]);
  const todays = slots.filter((s) => s.weekday === isoWeekday(date));
  const period = todays.find((s) => String(s.period) === sp.period)?.period ?? todays.find((s) => date === today && s.starts && s.starts <= now && (!s.ends || s.ends >= now))?.period ?? todays[0]?.period ?? null;
  const sheet = await attendanceSheet(me.collegeId, id, date, period ?? -1);
  if (!sheet) notFound();
  const avg = sheet.students.length ? Math.round(sheet.students.reduce((a, s) => a + (s.pct ?? 0), 0) / sheet.students.length) : 0;
  const low = sheet.students.filter((s) => s.pct != null && s.pct < 75);
  const days = Array.from({ length: WEEK_BACK + 1 }, (_, i) => dayBack(today, i)).filter((d) => slots.some((s) => s.weekday === isoWeekday(d)));
  const href = (d: string, p?: number) => `/me/teach/class/${id}?date=${d}${p != null ? `&period=${p}` : ""}`;

  return (
    <div className="flex flex-col gap-4">
      <Link href="/me/teach?section=classes" className="inline-flex items-center gap-1.5 text-[13px] font-semibold"><ArrowLeft size={15} aria-hidden /> All my classes</Link>
      <header className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5">
        <h1 className="font-lp-display text-[22px] font-bold">{sheet.code} · {sheet.title}</h1>
        <p className="text-[13px] text-[var(--m-muted)]">{sheet.label}</p>
        <div className="mt-3 flex flex-wrap gap-6"><div><b className="font-lp-display text-[24px]">{sheet.students.length}</b><small className="block text-[12px] text-[var(--m-muted)]">students</small></div>
          <div><b className="font-lp-display text-[24px]">{avg}%</b><small className="block text-[12px] text-[var(--m-muted)]">average attendance</small></div>
          <div><b className={`font-lp-display text-[24px] ${low.length ? "text-[#b4141f]" : ""}`}>{low.length}</b><small className="block text-[12px] text-[var(--m-muted)]">below 75%</small></div></div>
      </header>

      <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5">
        <h2 className="mb-3 font-lp-display text-[16px] font-bold">Take attendance</h2>
        {days.length === 0 ? <p className="text-[13.5px] text-[var(--m-muted)]">This class is not on the timetable.</p> : (
          <>
            <nav aria-label="Day" className="flex flex-wrap gap-2">{days.map((d) => <Link key={d} href={href(d)} className={d === date ? "sd-chip on" : "sd-chip"}>{d === today ? "Today" : `${DAY_NAMES[isoWeekday(d) - 1].slice(0, 3)} ${d.slice(8)}`}</Link>)}</nav>
            <nav aria-label="Period" className="mt-2 flex flex-wrap gap-2">{todays.map((s) => <Link key={s.period} href={href(date, s.period)} className={s.period === period ? "sd-chip on" : "sd-chip"}>Period {s.period}{s.starts ? ` · ${s.starts}` : ""}</Link>)}</nav>
            {period != null && <div className="mt-4"><AttendanceSheet key={`${date}-${period}`} offeringId={id} date={date} period={period} taken={sheet.taken} absentAtStart={[...sheet.absent]} students={sheet.students.map((s) => ({ id: s.id, name: s.name, admissionNo: s.admissionNo, pct: s.pct }))} /></div>}
          </>)}
      </section>

      {low.length > 0 && (
        <section className="rounded-2xl border border-[#f4b8be] bg-[#fff] p-5"><h2 className="mb-2 font-lp-display text-[16px] font-bold">Falling short of 75%</h2>
          <ul className="grid gap-1 sm:grid-cols-2">{low.map((s) => <li key={s.id} className="flex justify-between text-[13.5px]"><span>{s.name}</span><b className="text-[#b4141f]">{s.pct}%</b></li>)}</ul></section>)}
    </div>
  );
}
