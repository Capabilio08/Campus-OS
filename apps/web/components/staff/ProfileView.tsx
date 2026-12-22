import { GraduationCap, Handshake, Sparkles } from "lucide-react";
import type { InsightView, MentorApplicationView } from "@/lib/staff/profile";
import { initialsOf, missingFromProfile, profileCompleteness, type ProfileData } from "@/lib/staff/profile-shared";
import { InsightForm, MentorApply, ProfileEditor, SimpleAction } from "./ProfileForms";

export interface TeachingRow { id: string; title: string; studyYear: number; section: string; academicYear: string; level: string | null; score: number | null }

function Avatar({ complete, name }: { complete: number; name: string }) {
  const r = 58;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-[136px] w-[136px]">
      <svg viewBox="0 0 136 136" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="68" cy="68" r={r} fill="none" stroke="var(--m-rule)" strokeWidth="5" />
        <circle cx="68" cy="68" r={r} fill="none" stroke="var(--m-accent)" strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - complete / 100)} />
      </svg>
      <div className="st-serif absolute inset-[10px] flex items-center justify-center rounded-full bg-[linear-gradient(145deg,#2a8a72,#123f34)] text-[42px] font-semibold text-[#fff]" role="img" aria-label={`${name}, profile ${complete} percent complete`}>
        {initialsOf(name)}
      </div>
    </div>
  );
}

const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });

/**
 * A faculty member's own profile. Everything here is real: the identity, qualifications and about come from what they wrote, "Teaching this year"
 * from the subjects their HOD assigned and their subject checks, mentoring from their application and the HOD's decision, insights from what they shared.
 */
export function ProfileView({ name, roleLabel, college, branch, data, insights, application, teaching, stats, canApplyToMentor }: {
  name: string;
  roleLabel: string;
  college: string;
  branch: string | null;
  data: ProfileData;
  insights: InsightView[];
  application: MentorApplicationView | null;
  teaching: TeachingRow[];
  stats: { subjects: number; checks: number; modules: number };
  canApplyToMentor: boolean;
}) {
  const complete = profileCompleteness(data);
  const missing = missingFromProfile(data);
  const status = application?.status;

  return (
    <div className="grid gap-5 lg:grid-cols-[330px_1fr]">
      <aside className="st-sheet h-fit p-6 text-center lg:sticky lg:top-24">
        <div className="flex justify-center"><Avatar complete={complete} name={name} /></div>
        <p className="mt-2 text-[12px] text-[var(--m-muted)]">{missing.length === 0 ? "Profile complete." : `Profile ${complete}% complete. Add ${missing.slice(0, 2).join(" and ")}.`}</p>
        <h2 className="st-serif mt-4 text-[26px] font-semibold leading-tight">{name}</h2>
        <p className="mt-1 text-[13.5px] leading-snug text-[var(--m-muted)]">{data.headline || `${roleLabel}${branch ? `, ${branch}` : ""}`}</p>
        <p className="mt-0.5 text-[13px] font-semibold">{college}</p>

        <dl className="mt-5 grid grid-cols-4 gap-1 rounded-xl bg-[var(--m-ground)] p-3 text-center">
          {[["Years", data.experienceYears ?? "–"], ["Subjects", stats.subjects], ["Checks", stats.checks], ["Modules", stats.modules]].map(([k, v]) => (
            <div key={String(k)}>
              <dd className="st-serif text-[20px] font-semibold leading-none">{v}</dd>
              <dt className="mt-1 text-[10.5px] leading-tight text-[var(--m-muted)]">{k}</dt>
            </div>
          ))}
        </dl>

        {data.qualifications.length > 0 ? (
          <ul className="mt-5 space-y-3 text-left">
            {data.qualifications.map((q) => (
              <li key={`${q.degree}-${q.year ?? ""}`} className="flex gap-3">
                <GraduationCap size={18} className="mt-0.5 shrink-0 text-[var(--m-accent)]" aria-hidden />
                <div>
                  <p className="text-[13.5px] font-bold leading-snug">{q.degree}{q.year ? `, ${q.year}` : ""}</p>
                  {q.detail && <p className="text-[12.5px] leading-snug text-[var(--m-muted)]">{q.detail}</p>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-5 text-left text-[13px] text-[var(--m-muted)]">No qualifications added yet.</p>
        )}
        {data.pursuing && <p className="mt-4 text-left text-[13px]"><span className="font-bold">Studying for: </span>{data.pursuing}</p>}
      </aside>

      <div className="space-y-5">
        <ProfileEditor initial={data} />

        <section className="st-sheet p-6">
          <h3 className="st-serif text-[20px] font-semibold">About</h3>
          {data.about ? <p className="mt-3 max-w-[68ch] whitespace-pre-line text-[15px] leading-[1.7]">{data.about}</p> : <p className="mt-3 text-[14px] text-[var(--m-muted)]">Write a few lines about what you teach and how. Use Edit profile above.</p>}
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <h4 className="text-[13px] font-extrabold">Research interests</h4>
              {data.researchInterests.length === 0 ? <p className="mt-2 text-[13px] text-[var(--m-muted)]">None added yet.</p> : (
                <ul className="mt-2 flex flex-wrap gap-1.5">{data.researchInterests.map((t) => <li key={t} className="rounded-full bg-[var(--m-accent-soft)] px-3 py-1 text-[12.5px] font-semibold text-[var(--m-accent-ink)]">{t}</li>)}</ul>
              )}
            </div>
            <div>
              <h4 className="text-[13px] font-extrabold">Open to</h4>
              {data.openTo.length === 0 ? <p className="mt-2 text-[13px] text-[var(--m-muted)]">Nothing selected yet.</p> : (
                <ul className="mt-2 flex flex-wrap gap-1.5">{data.openTo.map((t) => <li key={t} className="rounded-full border border-[var(--m-soft)] px-3 py-1 text-[12.5px] font-semibold">{t}</li>)}</ul>
              )}
            </div>
          </div>
        </section>

        <section className="st-sheet p-6">
          <h3 className="st-serif text-[20px] font-semibold">Teaching this year</h3>
          <p className="mt-1 text-[13px] text-[var(--m-muted)]">Filled in for you from the subjects your Head of Department assigned.</p>
          {teaching.length === 0 ? (
            <p className="mt-3 text-[14px] text-[var(--m-muted)]">No subjects assigned yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--m-rule)]">
              {teaching.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-[15px] font-bold">{t.title}</p>
                    <p className="text-[12.5px] text-[var(--m-muted)]">Year {t.studyYear}{t.section ? `, Section ${t.section}` : ""}, {t.academicYear}</p>
                  </div>
                  {t.level ? <span className="ws-stamp text-[var(--m-accent-ink)]">{t.level} {Math.round(t.score ?? 0)}%</span> : <span className="ws-stamp text-[var(--m-muted)]">Check pending</span>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`st-sheet p-6 ${status === "approved" ? "border-[var(--m-accent)]" : ""}`}>
          <div className="flex items-start gap-4">
            <Handshake size={22} className="mt-1 shrink-0 text-[var(--m-accent)]" aria-hidden />
            <div className="min-w-0 flex-1">
              <h3 className="st-serif text-[20px] font-semibold">Mentoring students</h3>
              {status === "approved" ? (
                <>
                  <p className="mt-1 max-w-[62ch] text-[14px] leading-relaxed text-[var(--m-muted)]">Your Head of Department approved you as a mentor{application?.decidedAt ? ` on ${when(application.decidedAt)}` : ""}. Student project groups can now ask you to mentor them; their requests arrive in Projects.</p>
                  {application?.note && <p className="mt-2 text-[13.5px]"><span className="font-bold">Note from your HOD: </span>{application.note}</p>}
                  <p className="mt-2 text-[13px] text-[var(--m-muted)]">You mentor on: {application?.topics.join(", ")}.</p>
                </>
              ) : status === "pending" ? (
                <>
                  <p className="mt-1 max-w-[62ch] text-[14px] leading-relaxed text-[var(--m-muted)]">Sent on {application ? when(application.createdAt) : ""}. Your Head of Department decides from your experience, qualifications and the subjects you teach.</p>
                  <div className="mt-3"><SimpleAction body={{ action: "mentor_withdraw" }} label="Withdraw my application" /></div>
                </>
              ) : (
                <>
                  <p className="mt-1 max-w-[62ch] text-[14px] leading-relaxed text-[var(--m-muted)]">
                    {status === "declined" || status === "revoked" ? "Your last application was not approved" : "Students can ask a mentor to guide their project group."}
                    {status === "declined" || status === "revoked" ? (application?.note ? `: ${application.note}` : ". You can apply again once your profile shows more experience.") : " Apply, and your Head of Department decides from your experience."}
                  </p>
                  {canApplyToMentor ? <MentorApply /> : <p className="mt-2 text-[13px] text-[var(--m-muted)]">Heads of Department are offered to students without an application.</p>}
                </>
              )}
            </div>
          </div>
        </section>

        <section className="st-sheet p-6">
          <h3 className="st-serif text-[20px] font-semibold">Insights</h3>
          <p className="mt-1 max-w-[62ch] text-[13px] text-[var(--m-muted)]">Short notes on something you learned or tried in teaching. Colleagues in your college can read them. Your Head of Department can take one down. College announcements and events are posted by the HOD and the college admin, not here.</p>
          {insights.length === 0 ? <p className="mt-3 text-[14px] text-[var(--m-muted)]">You haven&apos;t shared an insight yet.</p> : (
            <ul className="mt-4 space-y-4">
              {insights.map((p) => (
                <li key={p.id} className="rounded-xl border border-[var(--m-rule)] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h4 className="text-[15px] font-bold leading-snug">{p.title}</h4>
                    <SimpleAction body={{ action: "insight_delete", id: p.id }} label="Delete" />
                  </div>
                  <p className="mt-1 max-w-[68ch] whitespace-pre-line text-[14px] leading-relaxed text-[var(--m-muted)]">{p.body}</p>
                  <p className="mt-2 flex items-center gap-1.5 text-[12px] text-[var(--m-off)]"><Sparkles size={13} aria-hidden />{when(p.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
          <InsightForm />
        </section>
      </div>
    </div>
  );
}
