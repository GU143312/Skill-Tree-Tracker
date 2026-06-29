# Evidence Matrix (Updated April 18, 2026)

Branch baseline: `main`  
Evidence run date: April 18, 2026

## A) Mandatory Topic Constraints (Instructor Rubric)

| Instructor Requirement | Current Status | Evidence |
| --- | --- | --- |
| Clear stakeholders + requirements (FR/NFR) | Done | `EX1-Team-3 Project Proposal.pdf`, `EX1-Team-3 Project Progress Report.pdf`, `server/src/assessment/assessment.schema.ts` |
| Architecture diagram + rationale | Done | Proposal/Progress UML sections + `docs/final/BACKEND_ARCHITECTURE.md` |
| Version control workflow (branches/PR/review) | Done | Merged PR history on GitHub (`main` includes merged feature branches) |
| CI build + test on push | Done | `.github/workflows/ci.yml` |
| Testing strategy + evidence | Done (with measurable baseline) | Jest unit/e2e + Vitest + collab scripts + coverage report |
| Project management evidence (issues/milestones/tasks) | Partially externalized in report; repository evidence exists | Progress report task ownership table + PR traceability |

## B) Functional and Quality Evidence

| Requirement | Status | Evidence Path |
| --- | --- | --- |
| Collaborative graph editing + DAG integrity | Done | `server/src/tree/tree.service.ts`, `server/src/tree/tree.service.spec.ts`, `server/src/tree/tree.fuzz.spec.ts` |
| Course fork and permission isolation | Done | `server/src/courses/course.service.ts`, `server/test/tree-flow.e2e-spec.ts` |
| Role model (teacher/student) | Done | `server/src/auth/auth.types.ts`, `server/src/courses/course.service.ts`, `client/src/types/app.ts` |
| AI assessment generation and fallback | Done | `server/src/assessment/assessment.service.ts`, `server/src/assessment/assessment.service.spec.ts`, `client/src/components/AssessmentPanel.tsx` |
| AI exception handling (503/timeout/auth), graceful degradation, provider taxonomy, and shared backend key handling | Done | `docs/final/AI_EVIDENCE_AND_FAILURE_HANDLING.md`, `docs/final/AI_ERROR_TAXONOMY.md`, `docs/final/AI_TEAM_ACCESS.md`, `server/src/assessment/assessment.service.ts`, `server/src/assessment/assessment.service.spec.ts`, `server/.env.example`, `client/.env.example` |
| Assessment draft approval flow | Done | `server/src/assessment/assessment.controller.ts`, `server/test/assessment.e2e-spec.ts`, `client/src/components/AssessmentPanel.tsx` |
| Real-time sync and persistence | Done | `server/src/collab/hocuspocus.service.ts`, `server/scripts/test-yjs-persistence.js` |
| Offline reconnect and conflict convergence | Done | `server/scripts/test-offline-reconnect.js`, `server/scripts/test-collab-conflict.js` |
| Latency target (<200ms p95) | Done in scripted validation | `server/scripts/benchmark-collab-latency.js`, `docs/final/VALIDATION_RESULTS_2026-04-18.md` |
| Member 2 collaboration appendix evidence | Done | `docs/final/MEMBER2_COLLAB_APPENDIX.md`, `docs/final/evidence/member2/` |

## C) Test and CI Snapshot (April 18, 2026)

| Check | Result |
| --- | --- |
| Backend lint | PASS |
| Backend unit tests | PASS (7 suites, 47 tests) |
| Backend e2e tests | PASS (3 suites, 14 tests; migrated + seeded DB) |
| Backend coverage gate | PASS (Statements 45.74%, Branches 39.85%, Functions 51.92%, Lines 46.53%) |
| Frontend lint | PASS |
| Frontend tests | PASS (4 files, 13 tests) |
| Frontend build | PASS |
| Collaboration suite | PASS (`COLLAB_SUITE_PASS`, `p95=2.16ms`, persistence restart `READ_OK`) |

## D) Still Missing for Final Submission Package

1. Final report PDF (>=15 pages with appendix).
2. 2-4 minute demo video file.
3. Annotated final tag + GitHub release note.
4. Final appendix screenshots (CI green run, coverage table, collab suite output, PR traceability screenshot).
