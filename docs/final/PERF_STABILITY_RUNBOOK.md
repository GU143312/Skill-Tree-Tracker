# Performance and Stability Runbook

## Preconditions

1. PostgreSQL is running and reachable via `DATABASE_URL`.
2. Backend dependencies are installed and Prisma client is generated.

```bash
cd server
npm install
npm run prisma:generate
npm run prisma:push
```

## One-command Suite (Recommended)

```bash
cd server
npm run test:collab:suite
```

Expected:

- isolated backend starts on `HTTP 3301` + `WS 3302`
- suite prints `COLLAB_SUITE_PASS`

Optional reuse mode:

```bash
REUSE_EXISTING_WS=true WS_URL=ws://127.0.0.1:3002 npm run test:collab:suite
```

## 1) Latency Benchmark (<200ms target)

```bash
cd server
npm run test:collab:latency
```

Optional parameters:

```bash
ROUNDS=50 MAX_LATENCY_MS=200 WS_URL=ws://localhost:3002 npm run test:collab:latency
```

Pass criteria:

- output contains `LATENCY_PASS`
- p95 <= target

## 2) Concurrent Conflict Convergence

```bash
cd server
npm run test:collab:conflict
```

Pass criteria:

- output contains `CONFLICT_PASS`
- no divergence between concurrent writers

## 3) Offline Reconnect Recovery

```bash
cd server
npm run test:collab:offline-reconnect
```

Pass criteria:

- output contains `OFFLINE_RECONNECT_PASS`
- offline updates appear after reconnect

## 4) Persistence Restart Verification

```bash
cd server
npm run test:yjs:write -- persistence-smoke
# restart backend
npm run test:yjs:read -- persistence-smoke
```

Pass criteria:

- output contains `WRITE_OK` and `READ_OK`

## Latest Baseline (April 18, 2026)

From `npm run test:collab:suite`:

- `COLLAB_SUITE_PASS`
- `LATENCY_SUMMARY min=1.66 avg=2.42 p50=2.32 p95=3.82 max=5.31`
- `CONFLICT_PASS`
- `OFFLINE_RECONNECT_PASS`
