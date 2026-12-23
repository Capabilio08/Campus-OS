import Link from "next/link";
import { ArrowRight, CheckCircle2, Download, ExternalLink, FileText, Link2, Sparkles, TriangleAlert, XCircle } from "lucide-react";
import { loadMetrics, type Metrics } from "@/lib/campus/accreditation/metrics";
import { loadEntries } from "@/lib/campus/accreditation/entries";
import { fill, type FilledItem, type Report } from "@/lib/campus/accreditation/report";
import { FRAMEWORKS, isFramework, PROFILE_FIELDS, TEMPLATES, type Framework } from "@/lib/campus/accreditation/templates";
import { saveProfileAction, saveSectionAction } from "@/app/org/campus/accreditation/actions";
import { ActionForm } from "./ActionForm";
import { Field } from "./Form";
import { PrintButton } from "./PrintButton";
import { Banner } from "./AcademicsScreens";
import "./accreditation.css";

export interface AccredParams { fw?: string; section?: string; blank?: string }
const go = (v: string, extra: Record<string, string | null | undefined> = {}) => `/org/campus/obe?v=${v}${Object.entries(extra).filter(([, x]) => x).map(([k, x]) => `&${k}=${encodeURIComponent(x!)}`).join("")}`;
const TONE = (p: number) => (p >= 80 ? "good" : p >= 50 ? "mid" : "bad");

async function reports(collegeId: string, m: Metrics) {
  return Promise.all(FRAMEWORKS.map(async (t) => fill(t.id, m, await loadEntries(collegeId, t.id))));
}
function Ring({ pct, size = 120 }: { pct: number; size?: number }) {
  return <div className="ar-ring" data-tone={TONE(pct)} style={{ width: size, height: size, background: `conic-gradient(var(--rc) ${pct * 3.6}deg, #eee9df 0)` }}><div><b>{pct}%</b><small>ready</small></div></div>;
}

export async function OverviewScreen({ collegeId }: { collegeId: string }) {
  const m = await loadMetrics(collegeId);
  const rs = await reports(collegeId, m);
  const done = rs.reduce((a, r) => a + r.done, 0), total = rs.reduce((a, r) => a + r.total, 0), pct = total ? Math.round((100 * done) / total) : 0;
  const todo = rs.flatMap((r) => r.sections.flatMap((s) => s.items.filter((i) => i.source === "empty").map((i) => ({ r, s, i })))).slice(0, 8);
  const auto = rs.reduce((a, r) => a + r.sections.reduce((b, s) => b + s.items.filter((i) => i.source === "auto").length, 0), 0);
  return (
    <div className="flex flex-col gap-5">
      <section className="ar-hero"><Ring pct={pct} size={150} />
        <div><small>Accreditation</small><h2>{pct >= 80 ? "Almost ready to submit" : pct >= 40 ? "Good progress. The rest needs your input." : "Let's get your reports started"}</h2>
          <p><b>{auto}</b> answers are filled from your own records, so nobody types them twice. <b>{total - done}</b> still need an answer.</p>
          <div className="ar-hk"><span><b>{done}</b> of {total} answered</span><Link href={go("profile")}>College profile <ArrowRight size={13} aria-hidden /></Link></div></div></section>
      <div className="ar-cards">{rs.map((r) => (
        <article key={r.id} className="ar-fw" data-tone={TONE(r.pct)}>
          <div className="ar-fh"><span>{r.code}</span><b>{r.pct}%</b></div><h3>{r.name}</h3><p>{TEMPLATES[r.id].body}</p>
          <i className="ar-bar"><u style={{ width: `${r.pct}%` }} /></i><small>{r.done} of {r.total} answered · {r.sections.filter((s) => s.done < s.total).length} sections to finish</small>
          <div className="ar-acts"><Link href={go("workspace", { fw: r.id })} className="o-btn">Fill in</Link><Link href={go("preview", { fw: r.id })} className="o-btn o-btn-ghost"><FileText size={14} aria-hidden /> Preview</Link></div></article>))}</div>
      <section className="ar-panel"><div className="ar-head"><h2>To do next</h2><small>unanswered questions, across all four reports</small></div>
        {todo.length === 0 ? <p className="ar-ok"><CheckCircle2 size={18} aria-hidden /> Everything is answered.</p> : <ul className="ar-todo">{todo.map(({ r, s, i }) => <li key={r.id + i.key}><Link href={go("workspace", { fw: r.id, section: s.id })}><em>{r.code}</em><span><b>{i.label}</b><small>{s.title}</small></span><ArrowRight size={14} aria-hidden /></Link></li>)}</ul>}</section>
    </div>
  );
}

function ItemField({ it }: { it: FilledItem }) {
  if (it.source === "auto") return (
    <div className="ar-item auto"><div><b>{it.label}</b>{it.hint && <small>{it.hint}</small>}</div><div className="ar-val"><span className="ar-chip"><Sparkles size={12} aria-hidden /> From Campus OS</span><strong>{it.value}</strong>{it.link && <Link href={it.link.href} className="ar-src">{it.link.label} <ExternalLink size={11} aria-hidden /></Link>}</div></div>
  );
  return (
    <div className="ar-item"><div><b>{it.label}</b>{it.hint && <small>{it.hint}</small>}</div>
      <div className="ar-val"><textarea name={`v_${it.key}`} defaultValue={it.value ?? ""} rows={it.long ? 4 : 1} maxLength={4000} className="o-input" placeholder={it.auto ? "Nothing recorded in Campus OS yet. Type the figure." : "Type the answer"} />
        <label className="ar-ev"><Link2 size={13} aria-hidden /><input name={`e_${it.key}`} defaultValue={it.evidence ?? ""} placeholder="Link to the supporting document (https://…)" className="o-input" /></label></div></div>
  );
}

export async function WorkspaceScreen({ collegeId, sp }: { collegeId: string; sp: AccredParams }) {
  const fw: Framework = isFramework(sp.fw) ? sp.fw : "naac";
  const m = await loadMetrics(collegeId);
  const r = fill(fw, m, await loadEntries(collegeId, fw));
  const sec = r.sections.find((s) => s.id === sp.section) ?? r.sections.find((s) => s.done < s.total) ?? r.sections[0];
  const i = r.sections.indexOf(sec), next = r.sections[i + 1];
  return (
    <div className="flex flex-col gap-5">
      <Banner title={`${r.code}: ${r.name}`} hint="Answer each question once. Figures from your records fill themselves." stats={[{ n: `${r.pct}%`, l: "answered" }, { n: r.total - r.done, l: "to go" }]}><Link href={go("preview", { fw })} className="o-btn"><FileText size={15} aria-hidden /> Preview the report</Link></Banner>
      <nav className="ar-tabs">{FRAMEWORKS.map((t) => <Link key={t.id} href={go("workspace", { fw: t.id })} data-on={t.id === fw}>{t.code}</Link>)}</nav>
      <div className="ar-split">
        <nav className="ar-side" aria-label="Sections">{r.sections.map((s) => <Link key={s.id} href={go("workspace", { fw, section: s.id })} data-on={s.id === sec.id} data-done={s.done === s.total}><span>{s.title}</span><em>{s.done}/{s.total}</em></Link>)}</nav>
        <section className="ar-panel"><div className="ar-head"><div><h2>{sec.title}</h2><small>{sec.blurb}</small></div></div>
          <ActionForm action={saveSectionAction} className="ar-form"><input type="hidden" name="framework" value={fw} /><input type="hidden" name="section" value={sec.id} />
            {sec.items.map((it) => <ItemField key={it.key} it={it} />)}
            <div className="ar-save"><button type="submit" className="o-btn">Save this section</button>{next && <Link href={go("workspace", { fw, section: next.id })} className="o-btn o-btn-ghost">Next: {next.title.replace(/^(Criterion )?\d+[:.]?\s*/, "")} <ArrowRight size={14} aria-hidden /></Link>}</div></ActionForm></section>
      </div>
    </div>
  );
}

export async function PreviewScreen({ collegeId, sp }: { collegeId: string; sp: AccredParams }) {
  const fw: Framework = isFramework(sp.fw) ? sp.fw : "naac", blank = sp.blank === "1";
  const m = await loadMetrics(collegeId);
  const [entries, profile] = await Promise.all([loadEntries(collegeId, fw), loadEntries(collegeId, "profile")]);
  const r: Report = fill(fw, m, blank ? new Map() : entries);
  const year = `${new Date().getFullYear()}`;
  const gaps = r.total - r.done;
  return (
    <div className="flex flex-col gap-5">
      <div className="ar-toolbar"><nav className="ar-tabs">{FRAMEWORKS.map((t) => <Link key={t.id} href={go("preview", { fw: t.id, blank: blank ? "1" : null })} data-on={t.id === fw}>{t.code}</Link>)}</nav>
        <div className="ar-tools"><Link href={go("preview", { fw, blank: blank ? null : "1" })} className="o-btn o-btn-ghost">{blank ? "Show my report" : "Blank template"}</Link><a href={`/api/campus/accreditation/export?type=report&fw=${fw}`} className="o-btn o-btn-ghost"><Download size={14} aria-hidden /> Spreadsheet</a><PrintButton /></div></div>
      {!blank && gaps > 0 && <p className="ar-gap"><TriangleAlert size={16} aria-hidden /> {gaps} question{gaps === 1 ? " is" : "s are"} still unanswered and show as &ldquo;To be provided&rdquo;. <Link href={go("workspace", { fw })}>Answer them</Link></p>}
      <article className="ar-doc" data-draft={!blank && gaps > 0}>
        <header className="ar-cover"><small>{TEMPLATES[fw].body}</small><h1>{r.name}</h1><h2>{m.collegeName}</h2>
          <dl>{PROFILE_FIELDS.map(([k, l]) => <div key={k}><dt>{l}</dt><dd>{blank ? "" : profile.get(k)?.value ?? <span className="ar-miss">To be provided</span>}</dd></div>)}<div><dt>Academic year</dt><dd>{blank ? "" : year}</dd></div></dl></header>
        <section className="ar-toc"><h3>Contents</h3><ol>{r.sections.map((s) => <li key={s.id}>{s.title}</li>)}</ol></section>
        {r.sections.map((s) => (
          <section key={s.id} className="ar-sec"><h3>{s.title}</h3><p className="ar-blurb">{s.blurb}</p>
            <table><thead><tr><th>No.</th><th>Particulars</th><th>Details</th><th>Supporting document</th></tr></thead>
              <tbody>{s.items.map((it, n) => (<tr key={it.key}><td>{n + 1}</td><td>{it.label}</td><td>{it.value ? <span className={it.source === "auto" ? "ar-live" : ""}>{it.value}</span> : blank ? "" : <span className="ar-miss">To be provided</span>}</td><td>{it.evidence ? <a href={it.evidence}>View document</a> : blank ? "" : "—"}</td></tr>))}</tbody></table></section>))}
        <footer className="ar-sign"><div><i />Prepared by (IQAC coordinator)</div><div><i />Principal</div><p>Figures marked in colour are read directly from the college&apos;s records on the date of printing.</p></footer>
      </article>
    </div>
  );
}

export async function ProfileScreen({ collegeId }: { collegeId: string }) {
  const [m, e] = await Promise.all([loadMetrics(collegeId), loadEntries(collegeId, "profile")]);
  return (
    <div className="flex flex-col gap-5">
      <Banner title="College profile" hint="These details appear on the cover of every report. Enter them once." stats={[{ n: PROFILE_FIELDS.filter(([k]) => e.get(k)?.value).length, l: `of ${PROFILE_FIELDS.length} filled` }]} />
      <section className="ar-panel"><div className="ar-head"><h2>{m.collegeName}</h2></div>
        <ActionForm action={saveProfileAction} className="grid gap-4 sm:grid-cols-2">{PROFILE_FIELDS.map(([k, l]) => <Field key={k} label={l}><input name={k} defaultValue={e.get(k)?.value ?? ""} maxLength={300} className="o-input" /></Field>)}<div className="sm:col-span-2"><button type="submit" className="o-btn">Save profile</button></div></ActionForm></section>
    </div>
  );
}

export async function ChecksScreen({ collegeId }: { collegeId: string }) {
  const m = await loadMetrics(collegeId);
  const ratio = m.faculty ? m.students / m.faculty : 0, bal = Math.abs(m.voucherDr - m.voucherCr) < 0.01;
  type Check = { area: string; label: string; value: string; ok: "pass" | "warn" | "bad"; note: string; href: string };
  const checks: Check[] = [
    { area: "Academic", label: "Student to faculty ratio", value: ratio ? `${ratio.toFixed(1)} : 1` : "—", ok: ratio > 0 && ratio <= 20 ? "pass" : "warn", note: "AICTE and NBA aim for 20 : 1 or better", href: "/org/campus/faculty" },
    { area: "Academic", label: "Pass rate", value: m.passPct == null ? "—" : `${m.passPct}%`, ok: (m.passPct ?? 0) >= 75 ? "pass" : "warn", note: "Aim for 75% or more", href: "/org/campus/results" },
    { area: "Academic", label: "Average attendance", value: m.attPct == null ? "—" : `${m.attPct}%`, ok: (m.attPct ?? 0) >= 75 ? "pass" : "warn", note: `${m.below75} students are below 75%`, href: "/org/campus/attendance?v=shortage" },
    { area: "Governance", label: "Statutory committees active", value: String(m.committees), ok: m.committees >= 5 ? "pass" : "bad", note: "Anti-ragging, IQAC, grievance, women's cell, discipline", href: "/org/campus/committees" },
    { area: "Governance", label: "IQAC meetings held", value: String(m.iqacMeetings), ok: m.iqacMeetings >= 1 ? "pass" : "bad", note: "Needed for NAAC Criterion 6", href: "/org/campus/committees" },
    { area: "Finance", label: "Accounts balanced", value: bal ? "Balanced" : "Mismatch", ok: bal ? "pass" : "bad", note: "Total debit must equal total credit", href: "/org/campus/finance" },
    { area: "Inventory", label: "Assets with photo proof", value: `${m.assetsWithProof} of ${m.assets}`, ok: m.assets > 0 && m.assetsWithProof === m.assets ? "pass" : "warn", note: "Every asset needs a proof photo", href: "/org/campus/inventory" },
    { area: "Transport", label: "Buses with expired papers", value: String(m.expiredBus), ok: m.expiredBus === 0 ? "pass" : "bad", note: "Insurance and fitness must be valid", href: "/org/campus/transport" },
    { area: "Library", label: "Overdue books", value: String(m.overdueBooks), ok: m.overdueBooks === 0 ? "pass" : "warn", note: "Follow up on returns", href: "/org/campus/library" },
    { area: "Hostel", label: "Open hostel complaints", value: String(m.openHostel), ok: m.openHostel === 0 ? "pass" : "warn", note: "Close unresolved complaints", href: "/org/campus/hostel" },
  ];
  const good = checks.filter((c) => c.ok === "pass").length;
  const Icon = { pass: CheckCircle2, warn: TriangleAlert, bad: XCircle };
  return (
    <div className="flex flex-col gap-5">
      <Banner title="Health checks" hint="What an inspector will check on the day, read live from your records." stats={[{ n: `${good}/${checks.length}`, l: "in order" }]} />
      <ul className="ar-checks">{checks.map((c) => { const I = Icon[c.ok]; return <li key={c.label} data-ok={c.ok}><Link href={c.href}><I size={20} aria-hidden /><span><b>{c.label}</b><small>{c.area} · {c.note}</small></span><em>{c.value}</em></Link></li>; })}</ul>
    </div>
  );
}
