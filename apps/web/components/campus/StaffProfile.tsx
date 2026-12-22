import Link from "next/link";
import { BookOpen, FlaskConical, Globe, GraduationCap, Landmark, Link2, Briefcase, Mail, MapPin, Microscope } from "lucide-react";
import { campusQueryParams } from "@/lib/campus/db";
import { EmptyState } from "@/components/org/ui";
import { ActionForm } from "./ActionForm";
import { ProfileForm, PublicationForm } from "./StaffForms";
import { ink, initials } from "./people-shared";
import { addPublicationAction, removePublicationAction, saveAcademicProfileAction } from "@/app/org/campus/faculty/[id]/actions";

const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const KIND: Record<string, string> = { paper: "Paper", thesis: "Thesis", research: "Research", book: "Book", patent: "Patent", other: "Talk or other", journal: "Journal", conference: "Conference", book_chapter: "Book chapter", monograph: "Monograph" };
const SECTIONS = [["overview", "About"], ["publications", "Publications"], ["research", "Research and grants"], ["edit", "Edit profile"]] as const;
const inr = (n: number | string | null) => (n == null ? "—" : `₹${Number(n).toLocaleString("en-IN")}`);

interface Pub { id: string | null; title: string; kind: string; venue: string | null; year: number | null; url: string | null; authors: string | null; own: boolean }

/** A teacher's academic profile: qualifications, research interests, publications, projects and grants. Clean, factual, no feed noise. */
export async function StaffAcademicProfile({ collegeId, staffId, userId, name, canEdit, section = "overview" }: { collegeId: string; staffId: string; userId: string; name: string; canEdit: boolean; section?: string }) {
  const [[st], [pf], own, college, projects, grants, patents, [mentor]] = await Promise.all([
    q<{ designation: string | null; qualification: string | null; department: string | null; joined: string | null; email: string | null }>(
      "select h.designation, h.qualification, d.name department, to_char(h.joined_on,'YYYY') joined, u.email from hr.staff h left join acad.departments d on d.id=h.department_id join platform.users u on u.id=h.user_id where h.id=$1 and h.college_id=$2", [staffId, collegeId]),
    q<{ headline: string | null; bio: string | null; qualifications: string | null; expertise: string[] | null; experience_years: number | null; scholar_url: string | null; orcid: string | null; linkedin_url: string | null; website_url: string | null; office_room: string | null; office_hours: string | null }>(
      "select headline, bio, qualifications, expertise, experience_years, scholar_url, orcid, linkedin_url, website_url, office_room, office_hours from hr.staff_profiles where college_id=$1 and user_id=$2", [collegeId, userId]),
    q<{ id: string; title: string; kind: string; venue: string | null; year: number | null; url: string | null }>("select id, title, kind, venue, year, url from hr.staff_publications where college_id=$1 and user_id=$2 order by year desc nulls last, created_at desc", [collegeId, userId]),
    // the Research module lists the college's publications by author text, so match on the full name
    q<{ title: string; kind: string; venue: string | null; published_year: number; doi: string | null; authors: string }>("select title, kind, venue, published_year, doi, authors from campus_ops.publications where college_id=$1 and authors ilike $2 order by published_year desc", [collegeId, `%${name.replace(/[%_]/g, "")}%`]),
    q<{ title: string; status: string; funding_agency: string | null; funding_amount: string | null; started_on: Date | null }>("select title, status, funding_agency, funding_amount::text, started_on from campus_ops.research_projects where college_id=$1 and lead_staff_id=$2 order by started_on desc nulls last", [collegeId, staffId]),
    q<{ title: string; agency: string; amount: string; status: string; sanctioned_on: Date | null }>("select title, agency, amount::text, status, sanctioned_on from campus_ops.grants where college_id=$1 and lead_staff_id=$2 order by sanctioned_on desc nulls last", [collegeId, staffId]),
    q<{ title: string; application_no: string | null; status: string; filed_on: Date | null }>("select title, application_no, status, filed_on from campus_ops.patents where college_id=$1 and inventors ilike $2 order by filed_on desc nulls last", [collegeId, `%${name.replace(/[%_]/g, "")}%`]),
    q<{ topics: string; open: boolean }>("select topics, open from social.mentors where college_id=$1 and user_id=(select auth_id from social.directory where college_id=$1 and platform_id=$2 limit 1)", [collegeId, userId]),
  ]);
  const pubs: Pub[] = [
    ...own.map((p) => ({ id: p.id, title: p.title, kind: p.kind, venue: p.venue, year: p.year, url: p.url, authors: null, own: true })),
    ...college.filter((c) => !own.some((o) => o.title.toLowerCase() === c.title.toLowerCase())).map((c) => ({ id: null, title: c.title, kind: c.kind, venue: c.venue, year: c.published_year, url: c.doi ? `https://doi.org/${c.doi}` : null, authors: c.authors, own: false })),
  ].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  const creds = (pf?.qualifications ?? st.qualification ?? "").split(/[,;/]/).map((c) => c.trim()).filter(Boolean);
  const href = (s: string) => `?tab=social&section=${s}`;
  const links = [
    [pf?.scholar_url, "Google Scholar", GraduationCap], [pf?.orcid ? `https://orcid.org/${pf.orcid}` : null, "ORCID", FlaskConical],
    [pf?.linkedin_url, "LinkedIn", Briefcase], [pf?.website_url, "Website", Globe],
  ] as const;
  const counts = { pubs: pubs.length, projects: projects.length, patents: patents.length + own.filter((p) => p.kind === "patent").length, grants: grants.length };
  const byYear = [...new Set(pubs.map((p) => p.year ?? 0))];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-4">
        <section className="rounded-3xl border border-[var(--m-rule)] bg-[#fff] p-6">
          <span className="grid h-16 w-16 place-items-center rounded-2xl text-[22px] font-bold text-[#fff]" style={{ background: ink(name) }} aria-hidden>{initials(name)}</span>
          <h2 className="mt-4 font-lp-display text-[19px] font-bold leading-tight">{name}</h2>
          <p className="mt-1 text-[13.5px] font-semibold text-[#0f7a6b]">{pf?.headline ?? st.designation ?? "Faculty"}</p>
          <p className="text-[12.5px] text-[var(--m-muted)]">{[st.designation, st.department].filter(Boolean).join(" · ")}</p>
          {creds.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{creds.map((c) => <span key={c} className="rounded-full bg-[#eef1fb] px-2.5 py-1 text-[12px] font-bold">{c}</span>)}</div>}
          <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--m-rule)] pt-4 text-center">
            {[["Publications", counts.pubs], ["Projects", counts.projects], ["Patents", counts.patents], ["Grants", counts.grants]].map(([l, n]) => <div key={l as string}><dd className="font-lp-display text-[20px] font-bold">{n}</dd><dt className="text-[11.5px] text-[var(--m-muted)]">{l}</dt></div>)}
          </dl>
        </section>
        <section className="rounded-3xl border border-[var(--m-rule)] bg-[#fff] p-5">
          <h3 className="text-[13px] font-bold">Find their work</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {links.filter(([u]) => u).map(([u, l, Icon]) => <li key={l}><a href={u as string} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-[13.5px] font-semibold hover:bg-[#faf9f5]"><Icon size={16} aria-hidden />{l}</a></li>)}
            {st.email && <li><a href={`mailto:${st.email}`} className="flex items-center gap-2.5 rounded-xl px-2 py-2 text-[13.5px] font-semibold hover:bg-[#faf9f5]"><Mail size={16} aria-hidden />{st.email}</a></li>}
            {(pf?.office_room || pf?.office_hours) && <li className="flex items-start gap-2.5 px-2 py-2 text-[13px]"><MapPin size={16} className="mt-0.5 shrink-0" aria-hidden /><span>{[pf?.office_room, pf?.office_hours].filter(Boolean).join(" · ")}</span></li>}
            {!links.some(([u]) => u) && !st.email && <li className="px-2 py-2 text-[13px] text-[var(--m-muted)]">No links added yet.</li>}
          </ul>
          {mentor && <p className="mt-3 border-t border-[var(--m-rule)] pt-3 text-[12.5px]"><b>Mentoring</b> {mentor.open ? "open" : "paused"}: {mentor.topics}</p>}
        </section>
      </aside>

      <main className="min-w-0 flex flex-col gap-4">
        <nav aria-label="Profile sections" className="flex flex-wrap gap-2">{SECTIONS.map(([k, l]) => <Link key={k} href={href(k)} className={section === k ? "sd-chip on" : "sd-chip"}>{l}</Link>)}</nav>

        {section === "overview" && (<>
          <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6">
            <h2 className="flex items-center gap-2 font-lp-display text-[16px] font-bold"><BookOpen size={16} aria-hidden /> About</h2>
            {pf?.bio ? <p className="mt-3 max-w-[75ch] whitespace-pre-wrap text-[14.5px] leading-relaxed">{pf.bio}</p> : <p className="mt-3 text-[13.5px] text-[var(--m-muted)]">No biography yet.{canEdit ? " Add one under Edit profile." : ""}</p>}
            <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-[13px]">
              {pf?.experience_years != null && <span><b>{pf.experience_years}</b> years of experience</span>}
              {st.joined && <span>At the college since <b>{st.joined}</b></span>}
            </div>
          </section>
          <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6">
            <h2 className="flex items-center gap-2 font-lp-display text-[16px] font-bold"><Microscope size={16} aria-hidden /> Research interests</h2>
            {pf?.expertise?.length ? <div className="mt-3 flex flex-wrap gap-2">{pf.expertise.map((t) => <span key={t} className="rounded-full border border-[#cfd6f7] bg-[#eef1fb] px-3 py-1 text-[13px] font-semibold">{t}</span>)}</div> : <p className="mt-3 text-[13.5px] text-[var(--m-muted)]">Not listed yet.</p>}
          </section>
          {pubs.length > 0 && <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6"><h2 className="font-lp-display text-[16px] font-bold">Recent publications</h2><PubList pubs={pubs.slice(0, 3)} staffId={staffId} canEdit={false} /><Link href={href("publications")} className="mt-3 inline-block text-[13px] font-semibold underline">All {pubs.length} publications</Link></section>}
        </>)}

        {section === "publications" && (<>
          {canEdit && (
            <details className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6"><summary className="cursor-pointer font-bold">+ Add a publication, patent or talk</summary>
              <div className="mt-4"><PublicationForm action={addPublicationAction} hidden={{ staffId }} /></div>
            </details>
          )}
          {pubs.length === 0 ? <EmptyState title="No publications listed" body={canEdit ? "Add papers, books, patents and talks above." : "Papers, books, patents and talks appear here."} /> : (
            <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6">
              {byYear.map((y) => (
                <div key={y} className="border-b border-[var(--m-rule)] py-4 first:pt-0 last:border-0 last:pb-0"><h3 className="mb-2 font-lp-display text-[15px] font-bold">{y || "Undated"}</h3><PubList pubs={pubs.filter((p) => (p.year ?? 0) === y)} staffId={staffId} canEdit={canEdit} /></div>
              ))}
            </section>
          )}
        </>)}

        {section === "research" && (<>
          <Block title="Research projects" icon={<FlaskConical size={16} aria-hidden />} empty="No research project led yet." items={projects.map((p) => ({ title: p.title, meta: [p.status.replace("_", " "), p.funding_agency, p.funding_amount ? inr(p.funding_amount) : null, p.started_on ? `since ${p.started_on.getFullYear()}` : null] }))} />
          <Block title="Grants" icon={<Landmark size={16} aria-hidden />} empty="No grant recorded." items={grants.map((g) => ({ title: g.title, meta: [g.agency, inr(g.amount), g.status, g.sanctioned_on ? `sanctioned ${g.sanctioned_on.getFullYear()}` : null] }))} />
          <Block title="Patents" icon={<Link2 size={16} aria-hidden />} empty="No patent recorded." items={patents.map((p) => ({ title: p.title, meta: [p.application_no, p.status, p.filed_on ? `filed ${p.filed_on.getFullYear()}` : null] }))} />
        </>)}

        {section === "edit" && (canEdit ? (
          <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6"><h2 className="mb-4 font-lp-display text-[16px] font-bold">Edit profile</h2>
            <ProfileForm action={saveAcademicProfileAction} values={pf ?? null} fallbackQualification={st.qualification} hidden={{ staffId }} /></section>
        ) : <EmptyState title="Only the college office can edit this profile" body="The staff member can edit it themselves from their own community page." />)}
      </main>
    </div>
  );
}

function PubList({ pubs, staffId, canEdit }: { pubs: Pub[]; staffId: string; canEdit: boolean }) {
  return (
    <ul className="flex flex-col gap-3">
      {pubs.map((p, i) => (
        <li key={(p.id ?? "c") + i} className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-semibold leading-snug">{p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{p.title}</a> : p.title}</p>
            <p className="text-[12.5px] text-[var(--m-muted)]">{[KIND[p.kind] ?? p.kind, p.venue, p.year].filter(Boolean).join(" · ")}{p.authors ? ` · ${p.authors}` : ""}</p>
          </div>
          {canEdit && p.own && p.id && <ActionForm action={removePublicationAction} className="flex"><input type="hidden" name="staffId" value={staffId} /><input type="hidden" name="pubId" value={p.id} /><button type="submit" className="o-btn o-btn-ghost !min-h-8 !px-3 !text-[12px]">Remove</button></ActionForm>}
        </li>
      ))}
    </ul>
  );
}

function Block({ title, icon, items, empty }: { title: string; icon: React.ReactNode; items: { title: string; meta: (string | null)[] }[]; empty: string }) {
  return (
    <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6">
      <h2 className="flex items-center gap-2 font-lp-display text-[16px] font-bold">{icon} {title}</h2>
      {items.length === 0 ? <p className="mt-3 text-[13.5px] text-[var(--m-muted)]">{empty}</p> : <ul className="mt-3 flex flex-col gap-3">{items.map((it, i) => <li key={i} className="border-b border-[var(--m-rule)] pb-3 last:border-0"><p className="text-[14.5px] font-semibold">{it.title}</p><p className="text-[12.5px] capitalize text-[var(--m-muted)]">{it.meta.filter(Boolean).join(" · ")}</p></li>)}</ul>}
    </section>
  );
}
