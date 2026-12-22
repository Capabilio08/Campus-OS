# Staff portal: product blueprint (founder and CTO view)

Status date: 2026-12-03. This replaces `workflow-map.md` as the source of truth. Update it when something ships.
Legend: **Built** works and is covered by the end-to-end script (`scripts/e2e-staff.mts`, 90 checks) or unit tests. **Built, needs AI** works but generation was
not run live because the model provider is not configured. **Partial** works with a stated gap. **Not built**.

## 1. Why this exists

Capabilio's student path only works if the person teaching is strong. The staff portal is the supply side of that promise: it finds what each faculty
member already knows in the subjects they are assigned, closes the gaps with material pitched at their level, saves them preparation time, and gives
college management a fair, private view of faculty development. It is a learning and support product, never an appraisal tool. Every design decision
below follows from that sentence.

Who we sell to: the principal, director and CEO of a college (they want a defensible faculty-development record for NAAC/NBA and visible improvement).
Who uses it daily: faculty (they get lesson material that saves hours) and HODs (they assign and mentor). If faculty do not find it useful, the reports are empty,
so **faculty value comes first and management reporting second**.

## 2. Roles and what each may do

| Role | Sees | Does |
|---|---|---|
| Faculty | own subjects, own check results, learning path, kits, own profile, Pulse feed, Students, Projects, Materials | confirm a subject, take checks and module assessments, prepare teaching kits, edit profile, share insights, apply to mentor |
| HOD (also a staff member) | everything a faculty member sees, plus a **department summary** (counts only, never a named person's scores; hidden below 3 faculty) | assign subjects, decide on mentor applications, post announcements and events in Pulse, take down an insight |
| Principal, vice principal (admin) | whole college, individual development reports, monthly report | everything above plus learning rules (pass mark, attempts), invitations, curriculum, College page |
| CEO, Director, Dean, Chairman (leader) | students, insights, outcomes, individual faculty reports and monthly report | read only |
| Student, TPO, company | not part of this portal | n/a |

Rules enforced **on the server**, not only on screen: HOD cannot open an individual report or the monthly report; HOD summary hides small groups;
faculty cannot assign, decide or change settings; no one can mark a module finished except by passing its assessment.

## 3. The end-to-end journey

1. **Invite** (admin, `/org/team`): email invitation, hashed expiring single-use token, staff sets own password. **Built.** Gap: employee ID and designation are not captured.
2. **Curriculum** (admin uploads, publishes): existing pipeline. **Built.** Data gap: many units are titled "Unit N" (shown as their first topics).
3. **Assign** (HOD, `/staff/assign`): tick several subjects for a person, year, section. **Built.** Faculty is notified.
4. **Confirm** (faculty, `/staff/subjects/[id]`): accept or ask for clarification; the subject check is blocked until confirmed. **Built.**
5. **Subject check** (15 questions, unit breakdown, every question independently re-solved, never repeated for that person). **Built.** Gap: no per-topic competency mapping, no timer or multi-select.
6. **Learning path** (`/staff/path`): one module per unit in syllabus order, weak units flagged, modules lock until the one before is passed. **Built.**
7. **Module** (`/staff/path/[unit]`): simplified concepts, older textbook versus today, what is new, how to teach it, a task, self-check, diagrams. **Built.** Gap: no verified sources or dates (a "confirm before teaching" list stands in).
8. **Module assessment** (10 questions, pass mark default 80, attempts cap, answers and explanations after submit, every attempt recorded). **Built**, tested end to end.
9. **Teaching kits** (`/staff/kit/[topic]`): notes, slides (presenter + PDF), plan for the hour, exam questions; **lab kits** for experiments. **Built.** Gap: no PowerPoint file download.
10. **Profile and community** (`/org/profile`, `/org/pulse`): profile, insights, mentor application, Pulse feed. **Built.** Gap: no photo upload.
11. **Mentoring** (`/staff/mentoring`): HOD approves from experience; students are offered only approved mentors. **Built.**
12. **Management reporting** (`/org/faculty`, `/org/faculty/[id]`, `/org/faculty/report`, CSV): statuses with reasons, department roll-up, supportive next steps. **Built.** Gap: report is on demand, not emailed monthly.

13. (removed 2026-12-04) **Recommendations** (`/staff/recommendations`): the next open module (no model), plus up to three AI suggestions to accept, postpone, dismiss or complete, on the default (gpt-oss) route with one retry and an hourly cap. **Built; needs migration 226.**

14. (removed 2026-12-04) **Research Companion** (`/staff/research`): OpenAlex paper search with verified DOI links and copyable references; AI guidance (question, gaps, method, statistics, structure, writing, proposal, talk, venue) with consent each time, nothing stored. **Built.** Gap: no Crossref or Semantic Scholar, no saved reading list.

Not built from the brief: career portfolio, PowerPoint export, onboarding profile fields (goals, language, weekly time),
appeals process for a flagged person, staff-visible audit of who viewed their report.

## 4. Information architecture (revised 2026-12-04)

One job per place. The staff header has only: **My subjects**, **Learning**, (HOD: Assign subjects, Mentoring), **College workspace**. Research and Recommendations were removed.

| Place | Job | Routes |
|---|---|---|
| My subjects | teach what you are assigned | `/staff`, `/staff/subjects/[id]` (confirm, check, unit modules, students of the branch), `/staff/units/[unit]`, `/staff/kit/[topic]`, `/staff/lab/[experiment]` |
| Learning | stay ahead in your branch and in teaching | `/staff/learning` (tracks, suggestion, active time, skills, history and scores), `/staff/learning/[module]` |
| Projects | build and share with colleagues | `/org/projects`, `/org/projects/ideas`, `/org/projects/sharing`, `/org/projects/peers` |
| Pulse and profile | college news, insights, mentor application | `/org/pulse`, `/org/profile` |
| Management | see development, not appraise | `/org/faculty`, `/org/faculty/[id]`, `/org/faculty/report` |

Branch tracks are curated in `lib/staff/tracks.ts` (AI, CSE, ECE, EEE, Mechanical, Civil, plus teaching craft for all). **A subject expert has not yet reviewed them.**
Active learning time counts a minute only while a learning page is visible and being used; login times are not recorded.

## 5. Data and migrations

219 assignments, subject-check bank and attempts. 220 fix to a curriculum guard trigger. 221 kits, modules, progress. 222 leadership role names.
223 lab kits. 224 profiles, mentor applications, insights. 225 confirmation, learning settings, module assessments and attempts. 227 branch tracks, active time, staff ideas, sharing, sessions and peer mentoring.
All new tables are server-only (row level security on, no policies, no grants), so the browser can never read them directly; every read goes through a route that checks the caller.

## 6. Privacy and fairness principles

- Individual development data is visible to the person, their college's principal/admin and leadership. Not to a HOD. Not to other faculty.
- A flag is a prompt to help, with the reason and the data behind it. The report says so in print. No automatic discipline.
- Averages over fewer than 3 people are never shown to a HOD.
- A person's private profile text, insights and research interests are theirs; management reports do not include them.
- Model prompts contain syllabus text only: never a person's name, scores, or research.
- Open: tell staff what is collected and who can see it (a one-page notice shown at first login). Not built.

## 7. AI architecture

Staff generation (kits, modules, lab kits, module assessments, research guidance) uses the `staff` route, which follows the app's own model: OpenAI gpt-oss-120b on
Amazon Bedrock (`LLM_PROVIDER=openai-compatible`, `LLM_MODEL`), with the app's fallback. `STAFF_PROVIDER`/`STAFF_MODEL` move only staff generation.
gpt-oss sometimes damages its JSON (a doubled brace, a junk prefix); `lib/ai/llm/loose-json.ts` repairs that before the schema check, and each staff call retries once.
Everything generated for teaching is stored once and shared, so cost scales with syllabus topics, not staff. Quality gates: schema validation, an independent second
solve for check questions, diagrams drawn from data and dropped when malformed, and a read-before-use note on every page.
Research references come only from OpenAlex records, never from the model; research text is not stored or logged.
Known limit: the model cannot browse, so "what is new in the field" cannot be guaranteed current.

## 8. Operations

- Environment: nothing new. `LLM_PROVIDER`, `LLM_MODEL`, `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY` (already set); optional `STAFF_PROVIDER`, `STAFF_MODEL`.
- Failure behaviour: a missing table or an out-of-credit model produces a plain message, never a blank page or a model call that is thrown away.
- Verify after every deploy: `node --env-file=.env.local --import tsx scripts/e2e-staff.mts` against the running app (94 checks, no model cost), and `scripts/e2e-staff-ai.mts` (17 checks, calls the model) after any change to a generator. Every model-calling staff route has a per-person hourly cap that fails closed. A local `npm run build` fails on untracked "name 2.ts" duplicate files in the working folder; a clean checkout does not have them.
- To do: error and latency alerts on the generation routes, a daily cost cap, a nightly job to precompute kits for popular subjects, an audit log of report downloads.

## 9. Risks, ranked

1. Model output or availability: gpt-oss needs repair and a retry, and the Anthropic fallback has no credit. Mitigation: add credit or a second fallback; precompute kits.
2. Faculty distrust (it feels like surveillance). Mitigation: HOD cannot see individuals, summary thresholds, supportive wording, a first-login privacy notice, an appeal route.
3. Content quality in calculation-heavy subjects (Mechanical, ECE, EEE). Mitigation: second solve; add a subject-lead review step before a question bank is shared.
4. Poor curriculum data (generic unit titles, subjects with no units). Mitigation: display titles from topics now; let the HOD correct titles.
5. No PowerPoint or native Excel files. Print-to-PDF and CSV cover most needs; add real files when a college asks.

## 10. Roadmap

- Now (done): confirm, check, path with locks, assessments, kits, lab kits, profile, Pulse, mentoring, leadership reports.
- Next 2 weeks: tune prompts per branch from faculty feedback; first-login privacy notice; photo upload; invite form fields; HOD editing of unit titles.
- Next 6 weeks: saved reading lists, monthly report by email, appeals, PowerPoint export.
- Later: per-topic competency map, college-controlled reading lists, MBA and MCA curricula, cross-college benchmarks (opt-in, anonymised).
