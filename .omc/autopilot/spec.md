# Capabilio ERP: Spec (Phase 0 output)

Standalone, multi-tenant College/University ERP for India. NOT coupled to the Capabilio portal DB.
Future: a separate admin portal reads student progress via the Integration Seam (below).

## Stack
pnpm + Turborepo · Next.js (App Router) · NestJS (Fastify) · Kysely + plain SQL migrations · Zod contracts
Postgres on Supabase (dev project `capabilio-erp-dev`, ap-south-1) · Supabase Auth (SSO) · S3/Supabase Storage · BullMQ/Redis later

## Architecture rules
1. Modular monolith. Module = `apps/api/src/modules/<name>/`; cross-module access only via `index.ts`; domain events via `platform.outbox`.
2. Schemas: `platform` (tenants, colleges, users, rbac, audit, outbox, workflow, notifications, documents) and one schema per domain (`adm`, `sis`, `acad`, `att`, `exam`, `fin`, `hr`, ...). Never exposed to Supabase Data API; `anon`/`authenticated` get no grants.
3. Tenancy: `college_id` on every domain table; RLS `college_id = current_setting('app.college_id')::uuid`; FORCE RLS; composite FKs `(college_id,id)`; app role `erp_app` has no BYPASSRLS; every request runs in `tenantTx()`.
4. Configurable-as-data: fee structures/rules, grading schemes, approval chains, leave policies, workflows are versioned rows with effective dates.
5. Immutable: `platform.audit_log` (hash-chained) and `exam.mark_ledger` are append-only (REVOKE UPDATE/DELETE + trigger).
6. PII: envelope encryption on sensitive columns (phone, address, guardian income, bank); Aadhaar stored only as last-4 + token (UIDAI). DPDP Act: consent log, erasure/retention flags.
7. Every module ships: DDL migration, Zod contracts, Nest module, OpenAPI, web screens, tests (isolation + business rules), seed data.

## Modules (34), build order
| # | Module | Key scope |
|---|---|---|
| 1 | Platform core | auth/SSO, RBAC, tenancy, audit, outbox |
| 2 | Notifications | email/SMS/WhatsApp/push adapters, templates, queue |
| 3 | Workflow/approvals | configurable chains, states, SLA |
| 4 | Documents | storage, versions, e-sign hook, certificates |
| 5 | Admissions/CRM | enquiry, application, merit, counselling, seat allotment |
| 6 | Student Information (SIS) | profile, guardians, enrollment, ID cards |
| 7 | Academics | programs, CBCS credits, syllabus, calendar, timetable |
| 8 | Attendance | manual/QR/biometric/face ingest, rules, shortage |
| 9 | Examinations | schedules, hall tickets, marks, grading, GPA/CGPA, revaluation, transcripts |
| 10 | Fees | structures, installments, scholarships, concessions, fines |
| 11 | Payments & reconciliation | gateway adapters (Razorpay), receipts, refunds |
| 12 | Accounts/Ledger | double-entry, vouchers, trial balance |
| 13 | HR & Staff | employees, contracts, service book |
| 14 | Leave & Attendance (staff) | policies, balances, approvals |
| 15 | Payroll | salary structures, statutory (PF/ESI/PT/TDS), payslips |
| 16 | Appraisal | cycles, forms, API scoring |
| 17 | Transport | routes, stops, vehicles, GPS ingest, fee link |
| 18 | Hostel & Mess | rooms, allotment, mess plans, fees |
| 19 | Library | catalog, circulation, fines, e-resources |
| 20 | Training & Placements | drives, eligibility, applications, offers |
| 21 | Alumni | directory, events, donations |
| 22 | Committees | anti-ragging, IQAC, grievance |
| 23 | Student services | bonafide/TC/certificates, counselling, scholarships |
| 24 | Events & Clubs | clubs, events, registrations, budgets |
| 25 | OBE (CO-PO-PSO) | mapping, attainment calculation |
| 26 | Accreditation reporting | NAAC/NBA/NIRF data capture + exports |
| 27 | LMS | courses, content, assignments, quizzes |
| 28 | Inventory/Purchase/Assets | stores, PO, GRN, asset register |
| 29 | Front desk/Visitors | visitor log, gate pass, enquiries, dispatch |
| 30 | Analytics & AI | dashboards, dropout risk, NL query, chatbot |
| 31 | Research & projects | projects, patents, grants, publications, FDP records |
| 32 | Communication hub | circulars, notice board, parent-teacher meetings, inbox |
| 33 | Student portfolio & credentials | skills, projects, achievements, verifiable credentials |
| 34 | Integrations | payment gateways, biometric devices, Google/Microsoft, APAAR/ABC (requirements unverified) |

## Scope notes (added after market research)
- Co-curricular (NSS/NCC/sports) lives in module 24; digital evaluation and proctoring in module 9; lesson plans/question bank in module 7; global search and e-sign in modules 1 and 4.
- Face-recognition attendance/proctoring use biometric data: consent flows required (DPDP); built last.
- ECAP (Engineering College Automation Package, Webpros, Visakhapatnam) is the incumbent in AP/Telangana engineering colleges. Migration promise is unverified until a real ECAP export is seen.

## Integration Seam (future student-progress admin portal)
`platform.outbox` events (`student.attendance.updated`, `exam.result.published`, `fin.fee.paid`, ...) + read-only `analytics.*` views and a scoped `progress_reader` role. No other coupling.

## Assumptions (AFK protocol; veto any)
1. Standalone DB, no FK to portal tables. Reversible.
2. Supabase Auth is the IdP; Keycloak dropped. Reversible (JWT `sub` only).
3. Razorpay for payments, MSG91/SES/WhatsApp Cloud API for notifications; adapters behind interfaces.
4. Autonomous/affiliated university exam variants handled by configurable scheme rows, not code.
5. Mobile apps out of scope; responsive web + push-ready APIs.
6. Biometric/face/GPS are ingest APIs for vendor devices, not device drivers.

## Pending decisions (ADR-level, not assumed)
- `decisions-pending.md`: (a) production hosting/KMS choice, (b) retention periods per record class, (c) Aadhaar usage legality per institution.

## Verification
Local: PGlite/embedded Postgres runs migrations + RLS isolation tests (no Docker needed). Dev project: apply the same migration files once `capabilio-erp-dev` exists. Production portal DB is never touched.
