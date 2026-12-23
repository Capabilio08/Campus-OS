import Link from "next/link";
import { ChevronLeft, ChevronRight, MapPin, UserCheck, Users } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { Banner } from "./AcademicsScreens";
import { ExamDetail, examsQuery, type Exam } from "./ExamBoard";
import "./exam-board.css";
import "./exam-season.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const kindOf = (e: Exam) => (e.exam_type?.startsWith("lab") || e.exam_type === "lab_internal" ? "lab" : e.session.toLowerCase());
const TYPE: Record<string, string> = { semester_final: "Semester final", mid_1: "Mid 1", mid_2: "Mid 2", lab_internal: "Lab internal", lab_external: "Lab external", quiz: "Quiz", other: "Exam" };
const dayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
const dayMonth = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
export interface SeasonParams { from?: string; prog?: string; exam?: string; all?: string }

/** The exam season as a date sheet: one column per day, forenoon and afternoon rows, every exam a card you can open. */
export async function ExamSeason({ collegeId, sp, canEdit, base }: { collegeId: string; sp: SeasonParams; canEdit: boolean; base: string }) {
  const prog = /^[0-9a-f-]{36}$/i.test(sp.prog ?? "") ? sp.prog! : null;
  const [anchor] = await q<{ monday: string }>(
    `select to_char(date_trunc('week', coalesce((select min(exam_on) from exam.schedule where college_id=$1 and exam_on >= current_date and ($2::uuid is null or program_id=$2)), (select max(exam_on) from exam.schedule where college_id=$1 and ($2::uuid is null or program_id=$2)), current_date)),'YYYY-MM-DD') monday`, [collegeId, prog]);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? "") ? addDays(sp.from!, -((new Date(`${sp.from}T00:00:00Z`).getUTCDay() + 6) % 7)) : anchor.monday;
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const [programs, exams, load, picked] = await Promise.all([
    q<{ id: string; name: string }>("select id, name from acad.programs where college_id=$1 order by name", [collegeId]),
    q<Exam>(examsQuery("e.exam_on >= $2::date and e.exam_on < ($2::date + 7) and ($3::uuid is null or e.program_id=$3)"), [collegeId, from, prog]),
    q<{ d: string; n: number }>("select to_char(exam_on,'YYYY-MM-DD') d, count(*)::int n from exam.schedule where college_id=$1 and exam_on >= $2::date - 14 and exam_on < $2::date + 49 and ($3::uuid is null or program_id=$3) group by 1", [collegeId, from, prog]),
    /^[0-9a-f-]{36}$/i.test(sp.exam ?? "") ? q<Exam>(examsQuery("e.id=$2"), [collegeId, sp.exam]) : Promise.resolve([]),
  ]);
  const exam = picked[0];
  const url = (o: Record<string, string | null | undefined>) => { const m = { from, prog, ...o }; return `${base}&${Object.entries(m).filter(([, v]) => v).map(([k, v]) => `${k === "from" ? "date" : k}=${v}`).join("&")}`; };
  const cell = (d: string, s: "FN" | "AN") => exams.filter((e) => e.iso === d && e.session === s);
  const busiest = days.map((d) => ({ d, n: exams.filter((e) => e.iso === d).length })).sort((a, b) => b.n - a.n)[0];
  const rooms = new Set(exams.map((e) => e.room).filter(Boolean)).size, unassigned = exams.filter((e) => !e.invigilator).length;
  const heat = Array.from({ length: 9 }, (_, i) => addDays(from, (i - 2) * 7));
  const loadOf = new Map(load.map((l) => [l.d, l.n])), peak = Math.max(1, ...load.map((l) => l.n));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-5">
      <Banner title="Exam date sheet" hint="The week's exams laid out by day and session. Open any exam for its hall, invigilator and students." stats={[{ n: exams.length, l: "exams this week" }, { n: rooms, l: "halls in use" }, { n: unassigned, l: "need an invigilator" }, { n: busiest?.n ? dayMonth(busiest.d) : "—", l: "busiest day" }]} />
      <div className="es-bar">
        <nav><Link href={url({ from: addDays(from, -7), exam: null })} aria-label="Previous week"><ChevronLeft size={18} /></Link><b>{dayMonth(days[0])} to {dayMonth(days[6])}</b><Link href={url({ from: addDays(from, 7), exam: null })} aria-label="Next week"><ChevronRight size={18} /></Link></nav>
        <form><input type="hidden" name="v" value={base.split("v=")[1]} /><input type="hidden" name="date" value={from} /><select name="prog" defaultValue={prog ?? ""} aria-label="Programme"><option value="">All programmes</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><button type="submit" className="o-btn">Apply</button></form>
      </div>
      <div className="es-weeks" role="navigation" aria-label="Jump to a week">{heat.map((w) => { const total = Array.from({ length: 7 }, (_, i) => loadOf.get(addDays(w, i)) ?? 0).reduce((a, b) => a + b, 0); return (
        <Link key={w} href={url({ from: w, exam: null })} data-on={w === from} title={`${total} exams`}><i style={{ height: `${Math.max(6, (100 * total) / (peak * 3))}%` }} /><small>{dayMonth(w)}</small></Link>); })}</div>

      <div className="es-sheet">
        <div className="es-corner" />
        {days.map((d) => <div key={d} className="es-dh" data-today={d === today} data-empty={!exams.some((e) => e.iso === d)}><small>{dayName(d)}</small><b>{Number(d.slice(8))}</b></div>)}
        {(["FN", "AN"] as const).map((s) => (
          <div key={s} className="es-row">
            <div className="es-sess" data-s={s}><b>{s === "FN" ? "Forenoon" : "Afternoon"}</b><small>{s === "FN" ? "9:30 to 12:30" : "2:00 to 5:00"}</small></div>
            {days.map((d) => { const list = cell(d, s); return (
              <div key={d} className="es-cell" data-empty={list.length === 0}>{list.map((e) => (
                <Link key={e.id} href={url({ exam: e.id })} className="es-card" data-k={kindOf(e)} data-on={sp.exam === e.id}>
                  <b>{e.code}</b><small>{e.program}</small><em><MapPin size={11} aria-hidden /> {e.room ?? "TBA"} <Users size={11} aria-hidden /> {e.writers}</em>{!e.invigilator && <u><UserCheck size={11} aria-hidden /> No invigilator</u>}</Link>))}</div>); })}
          </div>))}
      </div>
      {exams.length === 0 && <div className="al-empty"><b>No exams this week</b><p>Use the arrows or the strip above to find the exam weeks.</p></div>}
      {exam && <div className="es-detail"><ExamDetail exam={exam} collegeId={collegeId} all={sp.all === "1"} back={url({ exam: null })} allHref={url({ exam: exam.id, all: "1" })} canEdit={canEdit} /><p className="es-type">{TYPE[exam.exam_type ?? "semester_final"] ?? "Exam"}</p></div>}
    </div>
  );
}
