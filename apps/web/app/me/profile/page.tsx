import { redirect } from "next/navigation";
import { currentPerson } from "@/lib/campus/person";
import { campusQueryParams } from "@/lib/campus/db";
import { ActionForm } from "@/components/campus/ActionForm";
import { ProfileForm, PublicationForm, type ProfileValues } from "@/components/campus/StaffForms";
import { addMyPublicationAction, removeMyPublicationAction, saveMyProfileAction } from "../actions";

const KIND: Record<string, string> = { paper: "Paper", thesis: "Thesis", research: "Research", book: "Book", patent: "Patent", other: "Talk or other" };

/** Staff edit their own academic profile here. Students edit theirs on their profile page. */
export default async function EditProfile() {
  const me = await currentPerson();
  if (me.kind !== "staff") redirect("/me/people/me");
  const staffId = me.platformId ?? me.userId;
  const [[pf], [st], pubs] = await Promise.all([
    campusQueryParams<ProfileValues>("select headline, bio, qualifications, expertise, experience_years, scholar_url, orcid, linkedin_url, website_url, office_room, office_hours from hr.staff_profiles where college_id=$1 and user_id=$2", [me.collegeId, staffId]),
    campusQueryParams<{ qualification: string | null }>("select qualification from hr.staff where college_id=$1 and user_id=$2", [me.collegeId, staffId]),
    campusQueryParams<{ id: string; title: string; kind: string; venue: string | null; year: number | null }>("select id, title, kind, venue, year from hr.staff_publications where college_id=$1 and user_id=$2 order by year desc nulls last, created_at desc", [me.collegeId, staffId]),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="me-h">Edit profile</h1>
      <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6"><h2 className="mb-4 font-lp-display text-[16px] font-bold">About you</h2><ProfileForm action={saveMyProfileAction} values={pf ?? null} fallbackQualification={st?.qualification} /></section>
      <section className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6">
        <h2 className="mb-4 font-lp-display text-[16px] font-bold">Publications, patents and talks</h2>
        {pubs.length > 0 && <ul className="mb-5 flex flex-col gap-3">{pubs.map((p) => (
          <li key={p.id} className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><p className="text-[14px] font-semibold">{p.title}</p><p className="text-[12.5px] text-[var(--m-muted)]">{[KIND[p.kind], p.venue, p.year].filter(Boolean).join(" · ")}</p></div>
            <ActionForm action={removeMyPublicationAction} className="flex"><input type="hidden" name="pubId" value={p.id} /><button type="submit" className="o-btn o-btn-ghost !min-h-8 !px-3 !text-[12px]">Remove</button></ActionForm></li>))}</ul>}
        <PublicationForm action={addMyPublicationAction} />
      </section>
    </div>
  );
}
