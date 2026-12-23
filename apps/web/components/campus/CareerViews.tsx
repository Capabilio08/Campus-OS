import { campusQueryParams } from "@/lib/campus/db";
import { signPaths } from "@/lib/pulse/media";
import { createServiceClient } from "@/lib/supabase/service";
import { EmptyState, Pill } from "@/components/org/ui";
import { Bar, Card } from "./ProfileKit";
import { tryPerson } from "@/lib/campus/api-person";
import { identityOf } from "@/lib/campus/identity";
import { startChatAction } from "@/app/me/actions";
import { ink, initials } from "./people-shared";
import { ProfileCard, SideRail } from "./social/PulseRail";
import { Create, Feed } from "./social/Feed";

/**
 * A student's Career OS life, read live from the same tables Career OS writes, so both show the same thing.
 * Matched on email. Interview transcripts and answers stay private to the student: only scores are shown.
 */
const q = <T,>(sql: string, p: unknown[]) => campusQueryParams<T>(sql, p);
const date = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "");
const KIND: Record<string, string> = { update: "Update", insight: "Insight", project: "Project", resource: "Resource", question: "Question", achievement: "Achievement" };
const words = (s: string | null) => (s ? s.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase()) : null);

async function account(email: string | null) {
  if (!email) return null;
  const [p] = await q<{ id: string; headline: string | null; bio: string | null; location: string | null; avatar_url: string | null; portfolio_slug: string | null; portfolio_public: boolean | null }>(
    "select id, headline, bio, location, avatar_url, portfolio_slug, portfolio_public from public.profiles where lower(email)=lower($1) limit 1", [email]);
  return p ?? null;
}
const NotLinked = () => <EmptyState title="No career activity yet" body="Tasks, projects, interviews and courses appear here once the student starts them." />;

/** What the student sees in their own community, shown read-only to the college. */
export async function PulseProfile({ email, name, collegeId, section = "feed" }: { email: string | null; name: string; collegeId: string; section?: string }) {
  const e = (email ?? "").toLowerCase();
  const [login] = await q<{ id: string }>("select id from auth.users where lower(email)=$1 limit 1", [e]);
  const [left] = await q<{ status: string }>("select status from sis.students where college_id=$1 and lower(email)=$2 limit 1", [collegeId, e]);
  if (!login) return <EmptyState title="No login yet" body="This student has no sign-in, so they have no community profile yet." />;
  const viewer = await tryPerson();
  const person = { userId: login.id, email: e, collegeId, name, kind: "student" as const, isAdmin: false, sub: "", studentId: null };
  const [mentor] = await q<{ topics: string; open: boolean }>("select topics, open from social.mentors where college_id=$1 and user_id=$2", [collegeId, login.id]);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_320px]">
      <aside className="flex flex-col gap-4">
        <ProfileCard me={person} readOnly tabMenu={{ base: "?tab=social", active: section }} extra={(left && left.status !== "active") || mentor ? (
          <div className="pr-side">
            {left && left.status !== "active" && <p>Campus access {left.status === "suspended" ? "paused" : "closed"}. The college keeps this record.</p>}
            {mentor && <p className={left && left.status !== "active" ? "mt-2" : ""}>{mentor.open ? "Offers mentoring in" : "Mentoring paused:"} {mentor.topics}</p>}
          </div>) : null} />
      </aside>
      <main className="min-w-0 flex flex-col gap-4">
        {section === "feed" && (<>
          {/* the signed-in admin posts from here, as the college, with this student already tagged so they are told */}
          <Create me={viewer ?? person} readOnly={!viewer} asCollegeDefault tagDefault={[{ id: login.id, name, sub: left ? "Student" : "Staff" }]} />
          <h2 className="sd-h !text-[17px]">{name.split(" ")[0]}’s posts, and posts that tag them</h2>
          <Feed me={person} authorId={login.id} withTagged readOnly basePath="?tab=social" />
        </>)}
        {section === "following" && (<><h2 className="sd-h !text-[17px]">What {name.split(" ")[0]} sees from people they follow</h2><Feed me={person} following readOnly basePath="?tab=social&section=following" /></>)}
        {section === "trending" && (<><h2 className="sd-h !text-[17px]">Trending at the college this week</h2><Feed me={person} trending readOnly basePath="?tab=social&section=trending" /></>)}
        {section === "communities" && <StudentCommunities collegeId={collegeId} userId={login.id} name={name} />}
        {section === "mentors" && <StudentMentors collegeId={collegeId} userId={login.id} name={name} />}
        {section === "messages" && (
          <div className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-6">
            <h2 className="sd-h !text-[17px]">Messages</h2>
            <p className="mt-2 max-w-[60ch] text-[14px]">A student’s private conversations with classmates and teachers are not visible to the college. You can message {name.split(" ")[0]} yourself, and your own conversations are in the community.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {left?.status === "active" && <form action={startChatAction}><input type="hidden" name="to" value={login.id} /><button type="submit" className="o-btn">Message {name.split(" ")[0]}</button></form>}
              <a href="/me/messages" className="o-btn o-btn-ghost">Your messages</a>
            </div>
          </div>
        )}
      </main>
      <aside className="hidden xl:block"><SideRail me={person} readOnly /></aside>
    </div>
  );
}

export async function CareerPerformance({ email, collegeId, studentId }: { email: string | null; collegeId: string; studentId: string }) {
  const me = await account(email);
  const recorded = await q<{ kind: string; title: string; issuer: string | null; occurred_on: Date | null }>("select kind, title, issuer, occurred_on from sis.portfolio_items where college_id=$1 and student_id=$2 order by occurred_on desc nulls last", [collegeId, studentId]);
  const achievements = recorded.length > 0 && <Card title="Recorded by the college"><ul className="flex flex-col gap-2 text-[13.5px]">{recorded.map((r, i) => <li key={i}><b>{r.title}</b> · {words(r.kind)}{r.issuer ? ` · ${r.issuer}` : ""} {date(r.occurred_on)}</li>)}</ul></Card>;
  if (!me) return <div className="flex flex-col gap-4"><NotLinked />{achievements}</div>;
  const id = [me.id];
  const [[role], [journey], elo, [arena], [tasks], interviews, languages, credentials, projects] = await Promise.all([
    q<{ role: string | null; goal: string | null; rating: number | null }>(
      `select c.name role, i.career_goal_text goal, e.rating::int rating from student_career_intent i left join careers c on c.id=i.primary_career_id left join student_career_elo e on e.student_id=i.student_id and e.career_id=i.primary_career_id where i.student_id=$1`, id),
    q<{ capability: string | null; career: string | null }>("select current_capability_phase::text capability, current_career_phase::text career from student_journeys where user_id=$1 order by updated_at desc limit 1", id),
    q<{ new_rating: number; change: number; reason: string | null; created_at: Date }>("select new_rating::int new_rating, change::int change, reason, created_at from elo_events where student_id=$1 order by created_at desc limit 30", id),
    q<{ rating: number | null }>("select (select rating::int from arena_ratings where user_id=$1) rating", id),
    q<{ tried: number; solved: number; guided: number }>(`select count(*)::int tried, count(*) filter (where is_correct)::int solved, (select count(*)::int from arena_attempt_completions where user_id=$1) guided from arena_challenge_completions where user_id=$1`, id),
    q<{ role_target: string | null; status: string; overall_score: number | null; started_at: Date | null }>("select role_target, status::text status, overall_score::int overall_score, coalesce(started_at, created_at) started_at from ai_interview_sessions where user_id=$1 order by created_at desc limit 20", id),
    q<{ track: string; lessons: number; correct: number; total: number }>("select track, count(*) filter (where completed_at is not null)::int lessons, coalesce(sum(correct),0)::int correct, coalesce(sum(total),0)::int total from language_lesson_progress where user_id=$1 group by 1 order by 1", id),
    q<{ subject_title: string | null; level: string | null; issued_at: Date | null }>("select subject_title, level::text level, issued_at from skill_credentials where user_id=$1 and revoked_at is null order by issued_at desc", id),
    q<{ title: string; status: string; score: number | null }>(
      `select coalesce((select title from roadmap_projects r where r.project_id=s.project_id limit 1),'Career project') title, s.status::text status, s.score::int score from roadmap_project_submissions s where s.student_id=$1
       union all select cp.title, 'class project', null from class_project_group_members m join class_projects cp on cp.id=m.project_id where m.user_id=$1`, id),
  ]);
  const [skills] = [await q<{ name: string; score: number }>("select k.name, ss.score::int score from student_skill_scores ss join skills k on k.id=ss.skill_id where ss.student_id=$1 order by ss.score desc limit 12", id)];
  const done = interviews.filter((i) => i.overall_score !== null);
  const trail = [...elo].reverse().map((e) => e.new_rating);
  const [lo, hi] = [Math.min(...trail), Math.max(...trail)];
  const line = trail.map((v, i) => `${(i / Math.max(1, trail.length - 1)) * 300},${70 - ((v - lo) / Math.max(1, hi - lo)) * 60}`).join(" ");
  const rating = role?.rating ?? elo[0]?.new_rating ?? arena?.rating ?? null;
  return (
    <div className="flex flex-col gap-4">
      <div className="cp-top">
        <div className="cp-elo">
          <small>ELO</small><b>{rating ?? "—"}</b>
          {trail.length > 1 ? <svg viewBox="0 0 300 80" role="img" aria-label={`ELO over the last ${trail.length} changes, from ${trail[0]} to ${trail[trail.length - 1]}`}><polyline points={line} /></svg> : <p>No rating history yet.</p>}
        </div>
        <div className="cp-role">
          <small>Chosen role</small><b>{role?.role ?? "Not chosen yet"}</b>
          {role?.goal && <p>{role.goal}</p>}
          <dl><div><dt>Skill stage</dt><dd>{words(journey?.capability ?? null) ?? "Not started"}</dd></div><div><dt>Career stage</dt><dd>{words(journey?.career ?? null) ?? "Not started"}</dd></div></dl>
        </div>
      </div>
      <div className="cp-stats">
        <div><b>{tasks.solved + tasks.guided}</b><span>Tasks completed</span><small>{tasks.tried} challenges tried</small></div>
        <div><b>{projects.length}</b><span>Projects</span><small>{projects.filter((p) => /verified|passed|approved/i.test(p.status)).length} verified</small></div>
        <div><b>{interviews.length}</b><span>AI interviews</span><small>{done.length ? `average ${Math.round(done.reduce((a, i) => a + (i.overall_score ?? 0), 0) / done.length)}` : "no score yet"}</small></div>
        <div><b>{languages.reduce((a, l) => a + l.lessons, 0)}</b><span>Lessons completed</span><small>{credentials.length} certificates</small></div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Courses">
          {languages.length === 0 && credentials.length === 0 ? <p className="text-[13px] text-[var(--m-muted)]">No course started yet.</p> : <div className="flex flex-col gap-3">
            {languages.map((l) => <Bar key={l.track} label={`${words(l.track)} · ${l.lessons} lessons done`} value={l.total ? Math.round((100 * l.correct) / l.total) : null} />)}
            {credentials.map((c, i) => <p key={i} className="text-[13.5px]"><Pill tone="ok">Certificate</Pill> <b>{c.subject_title}</b> {c.level ? `· ${words(c.level)}` : ""} · {date(c.issued_at)}</p>)}
          </div>}
        </Card>
        <Card title="Projects">
          {projects.length === 0 ? <p className="text-[13px] text-[var(--m-muted)]">No project yet.</p> : <ul className="flex flex-col gap-2">{projects.map((p, i) => <li key={i} className="flex justify-between gap-3 text-[13.5px]"><b>{p.title}</b><span>{words(p.status)}{p.score !== null ? ` · ${p.score}` : ""}</span></li>)}</ul>}
        </Card>
        <Card title="AI interview sessions">
          {interviews.length === 0 ? <p className="text-[13px] text-[var(--m-muted)]">No interview taken yet.</p> : <ul className="flex flex-col gap-2">{interviews.slice(0, 8).map((i, n) => <li key={n} className="flex justify-between gap-3 text-[13.5px]"><span><b>{i.role_target ?? "Interview"}</b> · {date(i.started_at)}</span><span>{i.overall_score ?? words(i.status)}</span></li>)}</ul>}
        </Card>
        <Card title="Recent ELO changes">
          {elo.length === 0 ? <p className="text-[13px] text-[var(--m-muted)]">No activity yet.</p> : <ul className="flex flex-col gap-2">{elo.slice(0, 8).map((e, i) => <li key={i} className="flex justify-between gap-3 text-[13.5px]"><span>{e.reason ?? "Activity"} · {date(e.created_at)}</span><b className={e.change < 0 ? "text-[#b4141f]" : "text-[#1f6b3a]"}>{e.change > 0 ? "+" : ""}{e.change}</b></li>)}</ul>}
        </Card>
      </div>
      {skills.length > 0 && <Card title="Skills proven"><div className="grid gap-4 sm:grid-cols-2">{skills.map((k) => <Bar key={k.name} label={k.name} value={k.score} />)}</div></Card>}
      {achievements}
    </div>
  );
}

async function StudentCommunities({ collegeId, userId, name }: { collegeId: string; userId: string; name: string }) {
  const rows = await q<{ id: string; name: string; kind: string; about: string | null; members: number; mine: boolean }>(
    `select g.id, g.name, g.kind, g.about, (select count(*)::int from social.group_members m where m.group_id=g.id) members, exists(select 1 from social.group_members m where m.group_id=g.id and m.user_id=$2) mine
       from social.groups g where g.college_id=$1 and not g.archived order by 5 desc, g.name`, [collegeId, userId]);
  const mine = rows.filter((r) => r.mine);
  const card = (g: (typeof rows)[number]) => (
    <article key={g.id} className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5"><span className="text-[11.5px] font-bold uppercase tracking-wide text-[var(--m-muted)]">{g.kind}</span><h3 className="mt-1 font-bold">{g.name}</h3><p className="text-[12.5px] text-[var(--m-muted)]">{g.about ?? `${g.members} members`}</p><small className="text-[12px]">{g.members} members</small></article>
  );
  return (<>
    <h2 className="sd-h !text-[17px]">{name.split(" ")[0]}’s communities</h2>
    {mine.length === 0 ? <EmptyState title="Not in any community yet" body="Clubs they join, and class and department groups, appear here." /> : <div className="grid gap-4 sm:grid-cols-2">{mine.map(card)}</div>}
    {rows.some((r) => !r.mine) && <><h2 className="sd-h !text-[17px]">Other communities at the college</h2><div className="grid gap-4 sm:grid-cols-2">{rows.filter((r) => !r.mine).map(card)}</div></>}
  </>);
}

async function StudentMentors({ collegeId, userId, name }: { collegeId: string; userId: string; name: string }) {
  const [mentors, sent, mine] = await Promise.all([
    q<{ name: string; topics: string; about: string | null }>("select name, topics, about from social.mentors where college_id=$1 and open and user_id<>$2 order by name", [collegeId, userId]),
    q<{ name: string; status: string; message: string }>("select m.name, r.status, r.message from social.mentor_requests r join social.mentors m on m.college_id=r.college_id and m.user_id=r.mentor_id where r.college_id=$1 and r.student_id=$2 order by r.created_at desc limit 10", [collegeId, userId]),
    q<{ topics: string; open: boolean }>("select topics, open from social.mentors where college_id=$1 and user_id=$2", [collegeId, userId]),
  ]);
  return (<>
    {mine[0] && <div className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5"><h3 className="font-bold">{name.split(" ")[0]} mentors others</h3><p className="text-[13.5px]">{mine[0].open ? "Taking requests" : "Paused"} · {mine[0].topics}</p></div>}
    <h2 className="sd-h !text-[17px]">Mentoring requests from {name.split(" ")[0]}</h2>
    {sent.length === 0 ? <p className="text-[13.5px] text-[var(--m-muted)]">They haven’t asked anyone for mentoring yet.</p> : <ul className="flex flex-col gap-2">{sent.map((r, i) => <li key={i} className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-4 text-[13.5px]"><b>{r.name}</b> · {r.status}<br />{r.message}</li>)}</ul>}
    <h2 className="sd-h !text-[17px]">Mentors available at the college</h2>
    {mentors.length === 0 ? <EmptyState title="No mentors yet" body="Teachers and students who offer mentoring appear here." /> : <div className="grid gap-4 sm:grid-cols-2">{mentors.map((m) => <article key={m.name} className="rounded-2xl border border-[var(--m-rule)] bg-[#fff] p-5"><h3 className="font-bold">{m.name}</h3><p className="text-[13px] font-semibold">{m.topics}</p>{m.about && <p className="text-[12.5px] text-[var(--m-muted)]">{m.about}</p>}</article>)}</div>}
  </>);
}
