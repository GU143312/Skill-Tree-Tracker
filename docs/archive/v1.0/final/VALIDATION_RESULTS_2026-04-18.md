# Validation Results (April 18, 2026)

Branch: `chore/final-gate-validation` from `main` (`e4f3d7d`)
Environment: Windows, Docker Desktop PostgreSQL 15, Node 24.13.0, npm 11.6.2

## Backend Quality Gate

- `npm run lint` -> PASS
- `npm run test -- --runInBand` -> PASS (`7` suites, `47` tests)
- `npm run prisma:generate` -> PASS
- `DATABASE_URL=... npx prisma migrate deploy` -> PASS
- `DATABASE_URL=... npx tsx prisma/seed.ts` -> PASS
- `DATABASE_URL=... npm run test:e2e -- --runInBand` -> PASS (`3` suites, `14` tests)
- `npm run test:cov -- --runInBand` -> PASS
  - Statements: `45.74%`
  - Branches: `39.85%`
  - Functions: `51.92%`
  - Lines: `46.53%`

## Frontend Quality Gate

- `npm run lint` -> PASS
- `npm run test` -> PASS (`4` files, `13` tests)
- `npm run build` -> PASS (Vite reports one non-blocking chunk size warning)

## Collaboration Stability Evidence

- `npm run test:collab:suite` -> PASS (`COLLAB_SUITE_PASS`)
- Suite mode: isolated backend launched on `HTTP 3303` + `WS 3302`
- Latency benchmark:
  - `LATENCY_SUMMARY min=0.81 avg=1.19 p50=0.94 p95=2.16 max=3.54`
  - Threshold: `p95 <= 200ms` -> PASS
- Conflict convergence: `CONFLICT_PASS`
- Offline reconnect recovery: `OFFLINE_RECONNECT_PASS`
- Persistence restart recovery: `WRITE_OK` then `READ_OK` for the same Yjs snapshot marker

## Notes

1. `test:e2e` depends on seeded data for fixed IDs (`course-web-dev`, `tree-web-dev-official`), so seed step is required.
2. Assessment service fallback behavior is validated in unit tests with simulated provider failure paths.
3. `DISABLE_HOCUSPOCUS=true` is enforced in e2e setup to avoid unrelated websocket handles in API-level tests.
4. Member 1 follow-up validation: `NODE_OPTIONS=--trace-deprecation npm run test:e2e -- --runInBand` passed without the previous `pg` concurrent query deprecation warning after serializing transaction-scoped DAG checks.
5. The release checklist now includes Prisma generate + migration deploy before seed/e2e, matching CI and fresh database setup.

## AI Path and Failure-Handling Validation (Member 3)

- Command: `npm run test -- assessment/assessment.service.spec.ts --runInBand`
- Result: PASS (`1` suite, `9` tests)
- Verified scenarios:
  - Claude primary success -> `generationMode='ai'`
  - Claude `503` overload -> Gemini fallback success
  - Claude `401` authentication error -> Gemini fallback success
  - Claude timeout -> `manual-fallback` when no backup key exists
  - no provider key -> contextual `mock` questions
- Detailed report-ready evidence and narrative:
  - `docs/final/AI_EVIDENCE_AND_FAILURE_HANDLING.md`
