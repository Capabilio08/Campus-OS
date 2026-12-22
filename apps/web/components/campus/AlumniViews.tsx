import Link from "next/link";
import { Building2, CalendarDays, GraduationCap, HeartHandshake, MapPin, Search, Sparkles, UsersRound } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { OpsActionBtn, OpsFormPanel, type OpsField } from "./OpsFormPanel";
import { createAlumniAction, createAlumniEventAction, createDonationAction, createMentoringAction, setMentoringStatusAction } from "@/app/org/campus/ops-actions";
import { ink, initials } from "./people-shared";
import "./alumni.css";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const day = (v: Date | string | null) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const inr = (v: unknown) => `₹${Number(v ?? 0).toLocaleString("en-IN")}`;
const pretty = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const compact = (n: number) => (n >= 1e7 ? `${(n / 1e7).toFixed(1)} Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(1)} L` : n.toLocaleString("en-IN"));

export interface AlumRow { id: string; full_name: string; graduation_year: number | null; department: string | null; programme: string | null; company: string | null; role_title: string | null; city: string | null; email: string | null; willing_to_mentor: boolean }
const alumniQuery = (extra = "") => `select a.id, a.full_name, a.graduation_year, d.name department, a.programme, a.company, a.role_title, a.city, a.email, a.willing_to_mentor
  from campus_ops.alumni a left join acad.departments d on d.id=a.department_id where a.college_id=$1 ${extra} order by a.graduation_year desc nulls last, a.full_name`;

export const alumniFields = (depts: { id: string; name: string }[], v?: Partial<AlumRow & { linkedin_url: string | null; department_id: string | null }>): OpsField[] => [
  { name: "fullName", label: "Full name *", required: true, defaultValue: v?.full_name },
  { name: "graduationYear", label: "Batch (graduation year)", type: "number", placeholder: "2023", defaultValue: v?.graduation_year?.toString() },
  { name: "departmentId", label: "Department", type: "select", defaultValue: v?.department_id ?? "", options: [{ value: "", label: "Select department" }, ...depts.map((x) => ({ value: x.id, label: x.name }))] },
  { name: "programme", label: "Programme", placeholder: "B.Tech CSE", defaultValue: v?.programme ?? "" },
  { name: "company", label: "Company", defaultValue: v?.company ?? "" }, { name: "roleTitle", label: "Role", defaultValue: v?.role_title ?? "" },
  { name: "city", label: "City", defaultValue: v?.city ?? "" }, { name: "email", label: "Email", type: "email", defaultValue: v?.email ?? "" },
  ...(v ? [{ name: "linkedinUrl", label: "LinkedIn link (https://…)", defaultValue: v.linkedin_url ?? "" }] : []),
  { name: "willingToMentor", label: "Available to mentor current students", type: "checkbox", wide: true, defaultValue: v?.willing_to_mentor ? "on" : "" },
];

function Stat({ icon: Icon, n, label }: { icon: typeof UsersRound; n: string | number; label: string }) {
  return <div className="al-stat"><Icon size={18} aria-hidden /><b>{n}</b><small>{label}</small></div>;
}

function Person({ a }: { a: AlumRow }) {
  return (
    <Link href={`/org/campus/alumni/${a.id}`} className="al-person">
      <span className="al-face" style={{ background: ink(a.full_name) }} aria-hidden>{initials(a.full_name)}</span>
      <span className="al-who"><b>{a.full_name}</b><small>{[a.role_title, a.company].filter(Boolean).join(" · ") || "Career details pending"}</small>
        <em>{[a.department, a.city].filter(Boolean).join(" · ") || "—"}</em></span>
      {a.willing_to_mentor && <span className="al-tag">Mentor</span>}
    </Link>
  );
}

export async function AlumniNetwork({ collegeId, view, sp, canEdit }: { collegeId: string; view: string; sp: { q?: string; year?: string; dept?: string; status?: string }; canEdit: boolean }) {
  const depts = await q<{ id: string; name: string }>("select id, name from acad.departments where college_id=$1 order by name", [collegeId]);

  if (view === "directory") {
    const text = sp.q?.trim().slice(0, 80) ?? "", year = /^\d{4}$/.test(sp.year ?? "") ? Number(sp.year) : null, dept = /^[0-9a-f-]{36}$/i.test(sp.dept ?? "") ? sp.dept! : null, mentors = sp.status === "mentor";
    const [list, years] = await Promise.all([
      q<AlumRow>(alumniQuery(`and ($2::text is null or a.full_name ilike '%'||$2||'%' or a.company ilike '%'||$2||'%' or a.city ilike '%'||$2||'%' or a.role_title ilike '%'||$2||'%') and ($3::int is null or a.graduation_year=$3) and ($4::uuid is null or a.department_id=$4) and (not $5 or a.willing_to_mentor)`), [collegeId, text || null, year, dept, mentors]),
      q<{ y: number }>("select distinct graduation_year y from campus_ops.alumni where college_id=$1 and graduation_year is not null order by 1 desc", [collegeId]),
    ]);
    const groups = [...Map.groupBy(list, (a) => a.graduation_year ?? 0)];
    return (
      <div className="flex flex-col gap-5">
        <form className="al-filter" role="search"><input type="hidden" name="v" value="directory" />
          <label className="al-search"><Search size={17} aria-hidden /><input name="q" defaultValue={text} placeholder="Name, company, city or role" aria-label="Search alumni" /></label>
          <select name="year" defaultValue={year ?? ""} aria-label="Batch"><option value="">All batches</option>{years.map((x) => <option key={x.y} value={x.y}>Class of {x.y}</option>)}</select>
          <select name="dept" defaultValue={dept ?? ""} aria-label="Department"><option value="">All departments</option>{depts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <label className="al-check"><input type="checkbox" name="status" value="mentor" defaultChecked={mentors} /> Open to mentor</label>
          <button type="submit" className="o-btn">Filter</button>
          {(text || year || dept || mentors) && <Link href="?v=directory" className="o-btn o-btn-ghost">Clear</Link>}</form>
        {canEdit && <OpsFormPanel title="Add an alumnus" subtitle="One person at a time. Their profile opens from the directory." buttonLabel="Add alumnus" submitLabel="Save alumnus" action={createAlumniAction} fields={alumniFields(depts)} />}
        {list.length === 0 ? <div className="al-empty"><b>No alumni match</b><p>{text || year || dept || mentors ? "Try fewer filters." : "The directory is empty. Add the first graduate above."}</p></div> : groups.map(([y, rows]) => (
          <section key={y}><h2 className="al-year"><span>{y ? `Class of ${y}` : "Batch not set"}</span><small>{rows.length} alumni</small></h2>
            <div className="al-grid">{rows.map((a) => <Person key={a.id} a={a} />)}</div></section>))}
      </div>
    );
  }

  if (view === "events") {
    const events = await q<{ id: string; title: string; event_on: Date | null; location: string | null; kind: string; notes: string | null }>("select id, title, event_on, location, kind, notes from campus_ops.alumni_events where college_id=$1 order by event_on desc nulls last, created_at desc", [collegeId]);
    const today = new Date().toISOString().slice(0, 10);
    const upcoming = events.filter((e) => e.event_on && e.event_on.toISOString().slice(0, 10) >= today).reverse(), past = events.filter((e) => !upcoming.includes(e));
    const card = (e: (typeof events)[number], soon: boolean) => (
      <li key={e.id} className={soon ? "al-event soon" : "al-event"}><span className="al-date"><b>{e.event_on ? e.event_on.getDate() : "—"}</b><small>{e.event_on ? e.event_on.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }) : "No date"}</small></span>
        <span className="al-evbody"><b>{e.title}</b><small>{pretty(e.kind)}{e.location ? ` · ${e.location}` : ""}</small>{e.notes && <p>{e.notes}</p>}</span></li>);
    return (
      <div className="flex flex-col gap-5">
        {canEdit && <OpsFormPanel title="Plan an alumni event" subtitle="Reunions, webinars, mentoring sessions and networking meets." buttonLabel="New event" submitLabel="Save event" action={createAlumniEventAction} fields={[
          { name: "title", label: "Event title *", required: true, placeholder: "Annual Alumni Reunion" }, { name: "kind", label: "Type", type: "select", defaultValue: "reunion", options: ["reunion", "webinar", "mentoring", "networking", "fundraiser"].map((k) => ({ value: k, label: pretty(k) })) },
          { name: "eventOn", label: "Date", type: "date" }, { name: "location", label: "Location or link" }, { name: "notes", label: "Details", type: "textarea", wide: true }]} />}
        <section><h2 className="al-year"><span>Coming up</span><small>{upcoming.length}</small></h2>{upcoming.length ? <ol className="al-events">{upcoming.map((e) => card(e, true))}</ol> : <div className="al-empty"><b>Nothing planned</b><p>Plan a reunion or a guest talk to bring graduates back.</p></div>}</section>
        {past.length > 0 && <section><h2 className="al-year"><span>Held before</span><small>{past.length}</small></h2><ol className="al-events">{past.map((e) => card(e, false))}</ol></section>}
      </div>
    );
  }

  if (view === "mentoring") {
    const [pairs, open] = await Promise.all([
      q<{ id: string; alumni_name: string; company: string | null; student_id: string; student_name: string; roll_no: string | null; topic: string; status: string; created_at: Date }>(
        "select m.id, a.full_name alumni_name, a.company, s.id student_id, s.full_name student_name, s.roll_no, m.topic, m.status, m.created_at from campus_ops.alumni_mentoring m join campus_ops.alumni a on a.id=m.alumni_id join sis.students s on s.id=m.student_id where m.college_id=$1 order by (m.status='active') desc, m.created_at desc", [collegeId]),
      q<AlumRow & { mentees: number }>(alumniQuery("and a.willing_to_mentor").replace("select a.id,", "select (select count(*)::int from campus_ops.alumni_mentoring m where m.alumni_id=a.id and m.status='active') mentees, a.id,"), [collegeId]),
    ]);
    const all = await q<AlumRow>(alumniQuery(), [collegeId]);
    return (
      <div className="al-two">
        <div className="flex flex-col gap-4">
          {canEdit && <OpsFormPanel title="Pair a mentor with a student" subtitle="The pairing appears on the student's timeline." buttonLabel="New pairing" submitLabel="Create pairing" action={createMentoringAction} fields={[
            { name: "alumniId", label: "Alumni mentor *", type: "select", required: true, options: [{ value: "", label: "Select an alumnus" }, ...all.map((a) => ({ value: a.id, label: `${a.full_name}${a.company ? ` · ${a.company}` : ""}${a.willing_to_mentor ? " (open)" : ""}` }))] },
            { name: "topic", label: "Focus *", required: true, placeholder: "Interview prep and resume review" }, { name: "studentId", label: "Student *", type: "student", required: true, wide: true }]} />}
          {pairs.length === 0 ? <div className="al-empty"><b>No pairings yet</b><p>Pick an open mentor on the right and match them with a student.</p></div> : (
            <ul className="al-pairs">{pairs.map((p) => (
              <li key={p.id} className={p.status === "active" ? "al-pair" : "al-pair done"}>
                <span className="al-face sm" style={{ background: ink(p.alumni_name) }} aria-hidden>{initials(p.alumni_name)}</span><span className="al-link" aria-hidden />
                <span className="al-face sm" style={{ background: ink(p.student_name) }} aria-hidden>{initials(p.student_name)}</span>
                <span className="al-pairbody"><b>{p.topic}</b><small>{p.alumni_name}{p.company ? ` (${p.company})` : ""} with <Link href={`/org/campus/students/${p.student_id}`}>{p.student_name}</Link> · since {day(p.created_at)}</small></span>
                {canEdit && <OpsActionBtn label={p.status === "active" ? "Mark completed" : "Reopen"} onAct={setMentoringStatusAction.bind(null, p.id, p.status === "active" ? "completed" : "active")} />}
              </li>))}</ul>)}
        </div>
        <aside className="al-side"><h2>Open to mentor</h2>{open.length === 0 ? <p>No alumnus has said yes yet. Turn it on from their profile.</p> : <ul>{open.map((a) => <li key={a.id}><Link href={`/org/campus/alumni/${a.id}`}><b>{a.full_name}</b><small>{[a.role_title, a.company].filter(Boolean).join(" · ") || a.programme || "—"}</small></Link><em>{a.mentees} mentee{a.mentees === 1 ? "" : "s"}</em></li>)}</ul>}</aside>
      </div>
    );
  }

  if (view === "donations") {
    const [gifts, [tot], byPurpose, all] = await Promise.all([
      q<{ id: string; donor_name: string; amount: string; purpose: string; donated_on: Date; reference: string | null; alumni_id: string | null }>("select id, donor_name, amount::text, purpose, donated_on, reference, alumni_id from campus_ops.alumni_donations where college_id=$1 order by donated_on desc, created_at desc limit 100", [collegeId]),
      q<{ total: string; donors: number; avg: string; thisYear: string }>("select coalesce(sum(amount),0)::text total, count(distinct coalesce(alumni_id::text, donor_name))::int donors, coalesce(avg(amount),0)::text avg, coalesce(sum(amount) filter (where donated_on >= date_trunc('year', current_date)),0)::text \"thisYear\" from campus_ops.alumni_donations where college_id=$1", [collegeId]),
      q<{ purpose: string; total: string; n: number }>("select purpose, sum(amount)::text total, count(*)::int n from campus_ops.alumni_donations where college_id=$1 group by purpose order by sum(amount) desc limit 6", [collegeId]),
      q<AlumRow>(alumniQuery(), [collegeId]),
    ]);
    const max = Math.max(1, ...byPurpose.map((b) => Number(b.total)));
    return (
      <div className="flex flex-col gap-5">
        <div className="al-hero giving"><div><small>Raised from alumni</small><b className="big">{inr(tot.total)}</b></div><div className="al-hstats"><Stat icon={HeartHandshake} n={tot.donors} label="donors" /><Stat icon={Sparkles} n={inr(Math.round(Number(tot.avg)))} label="average gift" /><Stat icon={CalendarDays} n={inr(tot.thisYear)} label="this year" /></div></div>
        {canEdit && <OpsFormPanel title="Record a gift" subtitle="Scholarship funds, labs and general endowment." buttonLabel="Record gift" submitLabel="Save gift" action={createDonationAction} fields={[
          { name: "donorName", label: "Donor name *", required: true }, { name: "amount", label: "Amount (₹) *", type: "number", required: true }, { name: "purpose", label: "Purpose *", required: true, defaultValue: "Scholarship fund" }, { name: "donatedOn", label: "Date", type: "date" },
          { name: "alumniId", label: "Link to an alumnus", type: "select", options: [{ value: "", label: "Not linked" }, ...all.map((a) => ({ value: a.id, label: a.full_name }))] }, { name: "reference", label: "Receipt or UTR reference" }]} />}
        <div className="al-two">
          <section className="al-panel"><h2>Where the money goes</h2>{byPurpose.length === 0 ? <p className="al-note">No gifts recorded yet.</p> : byPurpose.map((b) => <div key={b.purpose} className="al-bar"><span>{b.purpose}<small>{b.n} gift{b.n === 1 ? "" : "s"}</small></span><i style={{ width: `${(100 * Number(b.total)) / max}%` }} /><b>{inr(b.total)}</b></div>)}</section>
          <section className="al-panel"><h2>Recent gifts</h2>{gifts.length === 0 ? <p className="al-note">Nothing yet.</p> : <ul className="al-ledger">{gifts.slice(0, 12).map((g) => <li key={g.id}><span>{g.alumni_id ? <Link href={`/org/campus/alumni/${g.alumni_id}`}>{g.donor_name}</Link> : g.donor_name}<small>{g.purpose} · {day(g.donated_on)}{g.reference ? ` · ${g.reference}` : ""}</small></span><b>{inr(g.amount)}</b></li>)}</ul>}</section>
        </div>
      </div>
    );
  }

  // overview (default)
  const [[n], batches, employers, cities, [pipe], [next]] = await Promise.all([
    q<{ alumni: number; mentors: number; employers: number; cities: number; years: number; raised: string; active: number }>(
      `select (select count(*)::int from campus_ops.alumni where college_id=$1) alumni, (select count(*)::int from campus_ops.alumni where college_id=$1 and willing_to_mentor) mentors, (select count(distinct lower(company))::int from campus_ops.alumni where college_id=$1 and company is not null) employers,
              (select count(distinct lower(city))::int from campus_ops.alumni where college_id=$1 and city is not null) cities, (select count(distinct graduation_year)::int from campus_ops.alumni where college_id=$1) years,
              (select coalesce(sum(amount),0)::text from campus_ops.alumni_donations where college_id=$1) raised, (select count(*)::int from campus_ops.alumni_mentoring where college_id=$1 and status='active') active`, [collegeId]),
    q<{ y: number; n: number }>("select graduation_year y, count(*)::int n from campus_ops.alumni where college_id=$1 and graduation_year is not null group by 1 order by 1 desc limit 10", [collegeId]),
    q<{ company: string; n: number }>("select min(company) company, count(*)::int n from campus_ops.alumni where college_id=$1 and company is not null and company<>'' group by lower(company) order by count(*) desc, min(company) limit 14", [collegeId]),
    q<{ city: string; n: number }>("select min(city) city, count(*)::int n from campus_ops.alumni where college_id=$1 and city is not null and city<>'' group by lower(city) order by count(*) desc, min(city) limit 6", [collegeId]),
    q<{ finalists: number }>("select count(distinct x.student_id)::int finalists from acad.section_students x join acad.sections s on s.id=x.section_id where s.college_id=$1 and s.semester >= (select max(semester) from acad.sections where college_id=$1) - 1", [collegeId]),
    q<{ title: string; event_on: Date; location: string | null; kind: string }>("select title, event_on, location, kind from campus_ops.alumni_events where college_id=$1 and event_on >= current_date order by event_on limit 1", [collegeId]),
  ]);
  const recent = await q<AlumRow>(alumniQuery().replace(" order by", " order by a.created_at desc,").replace(/$/, " limit 6"), [collegeId]);
  const maxB = Math.max(1, ...batches.map((b) => b.n)), maxE = Math.max(1, ...employers.map((e) => e.n)), maxC = Math.max(1, ...cities.map((c) => c.n));

  if (n.alumni === 0) return (
    <div className="flex flex-col gap-5">
      <div className="al-hero"><div><small>Alumni network</small><b className="big">Start your graduate network</b><p>Graduates open doors for current students: mentoring, guest talks, referrals and giving. It begins with a directory.</p></div></div>
      <ol className="al-steps"><li><b>1</b><span>Add graduates<small>Name, batch, company and city. Mark who can mentor.</small></span></li><li><b>2</b><span>Pair mentors with students<small>Shows on the student&apos;s timeline.</small></span></li><li><b>3</b><span>Plan an event<small>A reunion or a talk to bring them back.</small></span></li></ol>
      {canEdit && <OpsFormPanel title="Add the first alumnus" buttonLabel="Add alumnus" submitLabel="Save alumnus" action={createAlumniAction} fields={alumniFields(depts)} defaultOpen />}
    </div>);

  return (
    <div className="flex flex-col gap-5">
      <div className="al-hero"><div><small>Alumni network</small><b className="big">{n.alumni.toLocaleString("en-IN")} graduates</b><p>across {n.years} batch{n.years === 1 ? "" : "es"}, working at {n.employers} organisation{n.employers === 1 ? "" : "s"} in {n.cities} cit{n.cities === 1 ? "y" : "ies"}.</p></div>
        <div className="al-hstats"><Stat icon={UsersRound} n={n.mentors} label="open to mentor" /><Stat icon={GraduationCap} n={n.active} label="active pairings" /><Stat icon={HeartHandshake} n={`₹${compact(Number(n.raised))}`} label="given back" /></div></div>
      <div className="al-two">
        <section className="al-panel"><h2>Batches</h2><div className="al-rail">{[...batches].reverse().map((b) => <Link key={b.y} href={`?v=directory&year=${b.y}`}><i style={{ height: `${Math.max(8, (100 * b.n) / maxB)}%` }}><em>{b.n}</em></i><small>{String(b.y).slice(2) ? `'${String(b.y).slice(2)}` : b.y}</small></Link>)}</div></section>
        <section className="al-panel"><h2>Where they live</h2>{cities.length === 0 ? <p className="al-note">No cities recorded yet.</p> : cities.map((c) => <div key={c.city} className="al-bar sm"><span><MapPin size={13} aria-hidden /> {c.city}</span><i style={{ width: `${(100 * c.n) / maxC}%` }} /><b>{c.n}</b></div>)}</section>
      </div>
      <section className="al-panel"><h2>Where they work</h2>{employers.length === 0 ? <p className="al-note">No employers recorded yet.</p> : <div className="al-cloud">{employers.map((e) => <Link key={e.company} href={`?v=directory&q=${encodeURIComponent(e.company)}`} style={{ fontSize: `${12.5 + (4.5 * e.n) / maxE}px` }}><Building2 size={13} aria-hidden /> {e.company}<em>{e.n}</em></Link>)}</div>}</section>
      <div className="al-two">
        <section className="al-panel"><h2>Joining soon</h2><p className="al-big">{pipe.finalists.toLocaleString("en-IN")}</p><p className="al-note">students in their last two semesters will become alumni next. Add them to the directory as they graduate.</p></section>
        <section className="al-panel"><h2>Next event</h2>{next ? <><p className="al-big sm">{next.title}</p><p className="al-note">{day(next.event_on)}{next.location ? ` · ${next.location}` : ""} · {pretty(next.kind)}</p></> : <p className="al-note">Nothing planned. <Link href="?v=events">Plan an event</Link> to bring graduates back.</p>}</section>
      </div>
      <section><h2 className="al-year"><span>Recently added</span><Link href="?v=directory">See everyone</Link></h2><div className="al-grid">{recent.map((a) => <Person key={a.id} a={a} />)}</div></section>
    </div>
  );
}
