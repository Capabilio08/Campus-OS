# Capabilio ERP: product and architecture plan

Status: draft for the founder to challenge. Written 2026-12-18.

## 1. What we are building

A production campus platform for Indian colleges and universities, sold to institutions that today run ECAP,
MasterSoft, spreadsheets, or a mix. One record per student and per staff member; every office works from it.

Reference point: large universities (the founder named Harvard and Cambridge) do not run one monolithic ERP.
From public knowledge, they assemble a student system, a finance/HR system, a learning platform and many
integrations, and put one portal in front. Capabilio's bet is the opposite for Indian colleges: one platform,
because colleges here have no integration team. That bet only pays off if the shared record is real, so
**the shared core and its events come before breadth.**

## 2. Architecture decisions

| Decision | Choice | Why |
|---|---|---|
| Shape | Modular monolith, one deployable API, strict module boundaries | One engineer can run it; modules can be split later |
| Tenancy | `college_id` on every row, Postgres row-level security, forced | A bug in app code cannot leak another college's data |
| Identity | Supabase Auth; roles and permissions are data in our database | No second identity system |
| Integration | Transactional outbox events between modules | "Fee paid" releases the hall ticket without modules importing each other |
| Audit | Append-only, hash-chained log; marks get their own immutable ledger | Disputes and accreditation need proof |
| Config | Fee rules, grading schemes, approval chains, leave policies are versioned data | No code change when a college changes a rule |
| PII | Envelope encryption on sensitive columns; Aadhaar stored as last-4 plus token only | DPDP Act; UIDAI limits |

## 3. What "production" means here (checklist, not built yet unless marked)

- [x] Tenant isolation proven by automated tests against Postgres
- [x] Migrations as files, applied in order
- [ ] Separate staging and production Supabase projects; production never edited by hand
- [ ] CI: typecheck, unit tests, database tests on every push; deploy only from green
- [ ] Backups with a tested restore; point-in-time recovery enabled
- [ ] Error tracking and structured logs with a college id on every line
- [ ] Rate limiting and abuse protection on every public endpoint
- [ ] Security review before first real college; penetration test before the second
- [ ] Data-protection documents: privacy policy, consent log, retention schedule, breach procedure
- [ ] Load test at the largest target college (about 10,000 students, exam-day spike)
- [ ] Support runbooks and an on-call routine

## 4. Release plan

Build vertically: each module ships migration, API, screens, tests, and seed data together. No module is
marked Available until a user can complete its main task in the browser.

| Release | Goal | Modules |
|---|---|---|
| R0 (done, backend only) | Foundation | Tenancy, roles, audit, notifications engine, approvals engine, invites |
| R1 | A college can admit and know its students | People screens, Admissions, Student records, Documents |
| R2 | A college can teach and attend | Academic management, Attendance, Staff records |
| R3 | A college can examine and collect money | Examinations, Fees, Payments, Accounts |
| R4 | Replace ECAP end to end for an engineering college | Hostel, Transport, Library, Staff leave, Payroll, parent and student portals |
| R5 | Accreditation and growth | OBE, Accreditation reports, Placements, Alumni, Committees |
| R6 | Intelligence | Analytics and AI, Learning management, Research |

R1 to R4 is the minimum to credibly replace ECAP. R5 and R6 are what win against it.

## 5. Risks to decide on now

1. **Migration from ECAP is unproven.** We have not seen an ECAP export. Get one from a friendly college
   before promising migration anywhere.
2. **No pilot college yet.** Software for registrars is shaped by registrars. Sign one design partner
   before R1 screens are finalised.
3. **Scale of the work.** Thirty-four modules at production quality is a multi-quarter effort for a team.
   One engineer plus AI assistance can deliver R1 to R3 in a realistic timeframe if scope stays disciplined.
4. **Provider accounts missing.** SMS, email and WhatsApp need accounts. Not blocking R1.
5. **Biometric and face features** need consent flows and legal review. Late, by design.
