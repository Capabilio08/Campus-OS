# Data Scientist Arena: repository audit (2026-12-05)

Compared with the "complete production application" specification. Based on code search, the role blueprint and production table counts.
**Most items were not run or tried in a browser**, so "Exists" means the code is there, not that it was verified end to end.

## What is in production today
- Next.js on Vercel (Mumbai) with Supabase Postgres (Mumbai). 183 pages, 336 API routes, 209 migrations, 529 test files, no browser end-to-end tests.
- 289 public tables, all with row-level security enabled (this does not show that each policy is right).
- 42 users. Data Scientist: 29 tickets assigned to 2 students, 28 completed.
- CI: type check, lint, tests, build.

## Workstations in the specification
| # | Module | Status | Today |
|---|---|---|---|
| 1 | Business problem discovery | Partial | Each ticket has a requester and message; no questions back to them |
| 2 | Data acquisition and engineering | Partial | Pipeline workstation exists for other roles, not Data Scientist |
| 3 | SQL and databases | Exists | SQL workspace (SQLite, PostgreSQL in-process); Data Scientist uses it in storytelling |
| 4 | Python | Exists | Browser notebook (Pyodide) |
| 5 | Cleaning and preprocessing | Exists | Feature-engineering tickets |
| 6 | Exploratory analysis | Exists | Statistics workstation |
| 7 | Statistics and experiments | Exists | Experiment-design tickets |
| 8 | Feature engineering | Exists | |
| 9 | Machine learning | Partial | Binary classification only |
| 10 | Evaluation and optimisation | Partial | Evaluation yes; tuning not assessed |
| 11 | Deep learning | Missing | |
| 12 | MLOps and experiment tracking | Missing | |
| 13 | Deployment and APIs | Missing | |
| 14 | Monitoring and governance | Missing for this role | AI/ML role has drift exercises |
| 15 | BI and communication | Partial | Findings and a note; no presentation |

## Engines
| Engine | Status | Gap |
|---|---|---|
| A Python | Partial | Runs in the student's browser: no persistent environment, no server limits, model results are trusted from the client |
| B SQL | Partial | SQLite and PostgreSQL in-process; no MySQL, no per-student database server |
| C Datasets | Partial | Generated per ticket; no upload, Parquet, versioning or lineage |
| D Visualisation | Partial | Charts in the statistics workstation; no Matplotlib/Plotly in the notebook |
| E Machine learning | Partial | Classification; no regression, clustering or forecasting grading |
| F Experiment tracking | Missing | |
| G Model registry | Missing | |
| H Deployment | Missing | |
| I Monitoring | Missing | |
| J Assessment | Exists | Server-side deterministic grading, hidden labels, explain step |
| K AI mentor | Partial | Chat exists but calls Groq directly (no credit when last checked); no ticket context verified |
| L Scenarios | Partial | Generated from code templates; no admin authoring or versions per scenario |
| M Skill analytics | Exists | Skill evidence and ratings |
| N Portfolio | Exists | Evidence records with seals; new snapshot view not yet shipped |
| O Company simulation | Partial | Fictional companies and a weekly sprint; not the six companies specified |

## Operations
| Area | Status |
|---|---|
| Authentication, roles, rate limits | Exists; not security-tested for this audit |
| Application monitoring, tracing, alerts | Missing (Vercel logs only) |
| Backups and tested restore | Not verified (depends on the Supabase plan) |
| Staging environment | Missing; preview builds lack database settings |
| Load tests | Missing |
| Execution sandbox for server-side student code | A Judge0 host exists for programming courses; not used by the notebook |

## What needs things only the owner can provide
- Server-side Python, MLflow, model registry and prediction deployments need a long-running host with isolated workers. Vercel functions cannot do this. This is a new monthly cost.
- AI mentor and generation need working provider credit.
- Monitoring and backups need paid plans or a service account.

## Suggested order
1. Ship and test what is already built (three workstations, proof snapshot).
2. Make the six existing ticket types solid: real-browser test of each, end-to-end tests, fix what breaks.
3. Add scenario depth: one company with a connected project across the six types.
4. Decide on execution hosting. Engines F to I depend on it.
5. Experiment tracking, registry, deployment, monitoring, in that order.
6. Operations: error monitoring, staging, backup restore test, load test.
