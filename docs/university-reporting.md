# University and accreditation reporting in CapOS

## What colleges file today (AP, Telangana, India)

| Filing | To whom | When | What it asks for | Evidence |
|---|---|---|---|---|
| **Annual report of an affiliated college** | Kakatiya University (Academic Branch) | By 31 Dec for the year ending 31 Mar | 20 items: profile, courses and ceiling strength, library counts, NSS, sports, staff by cadre, gender and category (OC/BC/SC/ST), research, enrolment by course/year/category, results by division, events. Printed form plus a CD. Colleges that miss the date are left out of the university annual report and reported to the Executive Council and Academic Senate | Published proforma, read in full |
| **Annual affiliation return and inspection** | JNTUH, JNTUK, Osmania and similar | Each year before inspections (JNTUH: faculty selection in December, inspections after) | Online upload of faculty (PAN-based unique registration), staff, library, laboratories, building. JNTUH's Academic Audit Cell generates inspection reports from the uploaded data, and runs Aadhaar-based biometric attendance for faculty and students | JNTUH UAAC newsletter. Exact field lists not published in what we found |
| **Extension of provisional affiliation** | Osmania via its online University Management System | Yearly | Online application, fee per faculty member | Osmania circular via search result. Date unconfirmed |
| **NAAC AQAR** | NAAC, through the college IQAC | Before 31 Dec for the previous year, every year after accreditation | Seven criteria, each with numbered quantitative and qualitative metrics. Separate templates for universities, autonomous and affiliated colleges. NAAC's 2024 reform (binary accreditation) may change the metric list | NAAC AQAR guidelines from several universities. 2025 template not confirmed |
| **AICTE approval and mandatory disclosure** | AICTE | Yearly, with the Approval Process Handbook | Self-disclosure and mandatory disclosure on the college website | AICTE handbook. Field list not read |
| **AISHE, NIRF, NBA SAR** | MoE, NIRF, NBA | Yearly or per cycle | Enrolment, staff, results, placement, research | Not researched in this pass |
| **TGCHE generic affiliation (Telangana UG)** | TGCHE | From 2023-24 | Degree colleges get generic, not course-wise, affiliation | TGCHE press note |

## Does it fit CapOS?

Yes, and for a clear reason. Almost every table in these forms is a count of data a college already keeps: students by course, gender and category; staff by cadre and department; results; library holdings; placements; publications. Today a clerk re-types those numbers from registers into a Word form every year. CapOS holds the source records, so it can compute them.

What CapOS cannot know, a person types in once per year: NSS and sports details, laboratory lists, land and building details, narrative paragraphs, evidence links.

## Gaps in CapOS data, found while mapping the Kakatiya form

- Staff gender and category (OC/BC/SC/ST) are not recorded. The staff-by-category table is typed in for now. Add the two fields to staff profiles to make it automatic.
- Results are stored as pass or fail with SGPA, not as divisions (I with distinction, I, II, pass). Divisions are typed in. A rule per university converting SGPA to division would automate it.
- Students have no year-of-study column. Enrolment is by course, gender and category for active students.
- Journals and periodicals, NSS and sports have no module yet.

## Architecture (built: slice 1)

```
packages/db/migrations/025_university_reports.sql
  reports.filings   one per college, format, year. status draft > in_review > approved > submitted
  reports.entries   typed-in values, one row per field
  reports.events    who did what, when (audit trail)
  RLS tenant isolation on all three. Permissions: reports.read, reports.manage, reports.approve

apps/api/src/modules/reports/
  templates.ts   the formats, as data: sections and fields, each "auto" or typed. Versioned with the code
  sources.ts     the auto fields: SQL that reads live records for the report's year (1 April to 31 March)
  service.ts     calendar, create, detail, save, state machine, freeze-on-submit
apps/api/src/modules/reports.controller.ts   /v1/reports/*

apps/web/app/app/reports/   calendar, all filings, the report form, print view (A4)
```

Design decisions:

- **Formats are code, not database rows.** A university changes its form each year. A new format is one added object, with no migration and no admin screen.
- **Filing freezes a snapshot.** On "Mark as filed" the computed figures are stored. Later edits to student or staff records cannot change what was sent. Reopening discards the snapshot and goes live again.
- **Separate duties.** `reports.manage` prepares and sends for review. `reports.approve` approves, files and reopens. Principal and registrar hold manage. Only the principal approves. HODs can read.
- **Honest about certainty.** Each format carries `verified`. The Kakatiya format was copied from the published form. The affiliation return and NAAC AQAR are outlines, flagged in the UI to check against the current circular.

Tested: 8 new API tests (academic-year maths, unique field keys, auto-fill figures, validation, state machine, freeze, tenant isolation, permission). All 214 API tests pass.

## Next steps, in order

1. Confirm each university's current format with the college's IQAC or university circular, then replace the outlines. The most valuable first: JNTUK and JNTUH affiliation data sheets, and the current NAAC AQAR template.
2. Add staff gender and category, and an SGPA-to-division rule, to remove the two typed-in tables.
3. Evidence locker: attach documents to NAAC metric numbers.
4. AICTE mandatory disclosure and AISHE as new formats.
5. Export to Excel and PDF in the university's own layout.
6. A faculty registration (PAN) and biometric-attendance export if a university requires it.

## Sources

- Kakatiya University, Annual Report proforma for affiliated colleges 2018-19: https://kakatiya.ac.in//web/notifications/1800_AR%20Proforma%20Affiliated%20Colleges%202018%2019.pdf
- JNTUH University Academic Audit Cell newsletter 2022-23: https://jntuh.ac.in/uploads/newsletters/UAAC_2023.pdf
- NAAC AQAR guidelines (universities): https://www.bbau.ac.in/Docs/IQAC/AQARGuidelineUniversities.pdf
- TGCHE press note on generic affiliation: https://tgche.ac.in/pdfs/events/press%20note%20eng%2009.3.2023.pdf
- AICTE Approval Process Handbook: https://aicte.gov.in/sites/default/files/APH%202023%20-%2024.pdf
