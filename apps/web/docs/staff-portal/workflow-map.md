# Staff Portal: end-to-end workflow map (draft 1)

Goal: raise teaching quality so students' career paths improve. Every staff action is visible to the right
people above them. One data model, no duplicate surfaces.

## 1. What already exists (reuse, do not rebuild)

| Need | Already in repo |
|---|---|
| Roles | `faculty`, `hod`, `principal`, `vice_principal`, `tpo` in `lib/org/roles.ts`; one role per person per institution |
| Invite by admin | `lib/org/team.ts` (hashed token, 7-day TTL, inviter re-checked at accept), `/org/team`, `/invite` |
| Permissions | 10 keys, role defaults, per-person custom sets (`effectivePermissions`) |
| Curriculum upload | `curriculum_imports` -> `courses`, `course_units`, `unit_topics`, `course_outcomes`, frozen `curriculum_versions` (migration 048+) |
| Academic calendar | `lib/org/academic-calendar.ts`, HOD can set own branch |
| Materials / projects | `class_materials`, `class_projects`, groups, grading, `/org/materials`, `/org/projects` |
| Posts, chat | `org_posts`, `/org/posts`, `/org/chat` |
| Student asks staff to mentor a project group | `class_group_mentor_requests` (167), `lib/org/mentorship.ts` |
| Professional mentor sessions | `mentor_requests`, `pro_mentor_profiles`, `pro_mentor_hours` (199) |
| Question engine, integrity guard, credentials | `lib/question-bank`, `lib/integrity`, `lib/credentials`, `lib/passport` |
| Org shell | `app/org/layout.tsx`, `OrgShell`, `lib/org/nav.ts` (grouped, permission-filtered) |

## 2. What is missing (the build)

1. **Teaching assignment**: HOD assigns faculty to course x year x section. Nothing stores this today.
2. **Staff assessment + modules**: a diagnostic per assigned course, results -> personalised modules, mastery gate.
3. **Monthly assessment**: fresh set each month, never repeating a question a person has already seen.
4. **Staff public profile + social feed**: insights posts, followers, endorsements.
5. **Mentorship application**: staff applies, HOD approves on experience, then students can book sessions.
6. **Leadership roles**: chairman, CEO, director, dean, plus existing principal / vice principal. Read-mostly dashboards.
7. **Activity roll-up**: materials, projects, assessments, mentoring sessions summarised per staff, per department, per college.
8. **Early-warning rules** and the admin queue they feed.

## 3. The flow

```
Admin invites staff ──> staff accepts, sets password ──> membership (role=faculty, branch)
        │
Admin uploads curriculum (existing) ──> published curriculum_version
        │
HOD assigns  faculty × course × year × section   [NEW: teaching_assignments]
        │
Staff lands on Staff Home: "Your subjects" (from assignments)
        │
Diagnostic per assigned course (drawn from unit_topics + course_outcomes)   [NEW]
        │
Result -> gaps -> module list per course (skip mastered units)              [NEW]
        │  module -> short assessment -> pass unlocks next, fail -> remediation, retry cap
        │
Monthly assessment (fresh, per-person seen-question ledger)                  [NEW]
        │
Teaching actions (existing): upload material, assign project, grade, post
        │                          └─ all write rows the roll-up already reads
Public profile + insights feed; mentorship application -> HOD decision       [NEW]
        │
Approved mentor -> students see them in Mentors -> sessions                  [reuse 167/199]
        │
Roll-up -> HOD dept view -> Dean / VP / Principal / Director / CEO / Chairman [NEW views]
        │
Early-warning rules -> admin queue -> nudge staff first, then escalate       [NEW]
```

## 4. Who sees what

| Role | Sees | Acts |
|---|---|---|
| Faculty | own subjects, modules, scores, profile, own students' work | study, assess, share, assign, apply to mentor |
| HOD | own branch staff and subjects | assign subjects, approve mentors, see staff risk |
| Dean | all departments, read | comment, no assign |
| Vice-principal / principal | whole college | everything admin already has |
| Director / CEO / Chairman | whole college, read-only trend views | none (read only) |
| Admin | everything + invites + access | grant access, resolve alerts |

## 5. Data model sketch (not applied)

- `teaching_assignments(id, institution_id, membership_id, course_id, academic_year, year_of_study, section, assigned_by, status)` unique on (membership, course, academic_year, section)
- `staff_assessments(id, membership_id, course_id, kind[diagnostic|module|monthly], period, started_at, submitted_at, score)`
- `staff_assessment_items(assessment_id, question_id, response, correct)` plus `staff_seen_questions(membership_id, question_id)` for no-repeat
- `staff_modules(id, course_id, unit_id, title, body, order)` and `staff_module_progress(membership_id, module_id, status, best_score, attempts)`
- `staff_profiles(membership_id, headline, bio, expertise[], public)` and reuse `org_posts` with a `staff_insight` type
- `staff_mentor_applications(membership_id, years_experience, topics, status, decided_by, reason)`
- `staff_alerts(id, membership_id, rule, severity, status, created_at, resolved_by)`
- New role values `dean`, `director`, `ceo`, `chairman` in the memberships role check and `KIND_BY_ROLE` (kind `admin` is wrong for them: they need a new kind `leader`, read-only)

## 6. Risks I can already see

- **Role check constraint** on memberships needs a migration; the same list is in `schemas.ts`, `roles.ts`, `nav.ts`, and `landingFor`.
- **Question source**: staff questions must be subject-depth, not student MCQs. Needs the authoring pipeline (model drafts, runner or reviewer proves).
- **No-repeat** at scale means a large bank per course. Plan: generate per-unit, tag by topic and difficulty, track seen ids per person.
- **Surveillance perception**: show staff exactly what is tracked; nudge before escalating.
- **Untracked files**: the working tree has many ` 2.ts` duplicate files from a bad merge. Do not build on top of them.

## 7. Build slices (each shippable)

1. Roles + leadership kind, nav, landing.
2. `teaching_assignments` + HOD assign page + Staff Home.
3. Diagnostic + modules + mastery gate.
4. Roll-up views for HOD / leadership.
5. Profile, insights, mentorship application and HOD approval.
6. Monthly assessment + early warnings.
7. Demo seed with one sample login per role.
