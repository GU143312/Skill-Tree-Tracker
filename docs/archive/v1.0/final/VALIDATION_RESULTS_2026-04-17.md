# Validation Results (April 17, 2026)

Superseded by `docs/final/VALIDATION_RESULTS_2026-04-18.md`.

Branch: `codex/fix-gaps-ci-assessment-flow`  
Environment: local macOS, Node 22

## Backend Quality Gate

- `npm run lint` -> PASS
- `npm run test -- --runInBand` -> PASS (`6` suites, `27` tests)
- `npm run test:e2e` -> PASS (`2` suites, `7` tests)
- `npm run test:cov -- --runInBand` -> PASS
  - Statements: `35.82%`
  - Branches: `30.87%`
  - Functions: `43.20%`
  - Lines: `35.77%`

## Frontend Quality Gate

- `npm run lint` -> PASS
- `npm run test` -> PASS (`4` files, `10` tests)
- `npm run build` -> PASS

## Collaboration Stability Evidence

- `npm run test:collab:suite` -> PASS (`COLLAB_SUITE_PASS`)
- Suite mode: isolated backend launched on `HTTP 3301` + `WS 3302`
- Latency benchmark output:
  - `LATENCY_SUMMARY min=0.75 avg=1.54 p50=1.23 p95=3.13 max=6.10`
  - Threshold: `p95 <= 200ms` -> PASS
- Conflict convergence: `CONFLICT_PASS`
- Offline reconnect recovery: `OFFLINE_RECONNECT_PASS`

## Notes

- Demo-seed user upsert may warn when `user` table is unreachable in current DB; startup continues by design.
- During collab scripts, Prisma persistence fallback warning can appear when `document` table is unavailable; tests still validate sync behavior in memory mode.
