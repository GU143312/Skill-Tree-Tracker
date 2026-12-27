# Member 2 Collaboration Evidence Appendix

Run date: April 18, 2026  
Branch: `overall/member2-collab-evidence`  
Scope: realtime collaboration stability, conflict convergence, offline reconnect, and Yjs persistence restart recovery.

## Evidence Files

| Evidence | File |
| --- | --- |
| Full collaboration suite with restart recovery | `docs/final/evidence/member2/collab-suite-restart-2026-04-18.log` |
| High-round latency stress (`ROUNDS=200`) | `docs/final/evidence/member2/latency-rounds-200-2026-04-18.log` |
| High-round conflict stress (`ROUNDS=200`) | `docs/final/evidence/member2/conflict-rounds-200-2026-04-18.log` |
| Offline reconnect proof | `docs/final/evidence/member2/offline-reconnect-2026-04-18.log` |
| Restart recovery screenshot-style artifact | `docs/final/evidence/member2/restart-recovery-demo.svg` |

## Required Pass Markers

The latest run produced the required collaboration markers:

```text
LATENCY_PASS
CONFLICT_PASS
OFFLINE_RECONNECT_PASS
WRITE_OK
READ_OK
COLLAB_SUITE_PASS
```

## Full Suite Summary

The full suite started an isolated backend on `HTTP 3301` and `WS 3302`, ran the realtime checks, wrote a Yjs document snapshot, restarted the backend, and read the same snapshot from PostgreSQL.

Key excerpt:

```text
LATENCY_ROUNDS 30
LATENCY_SUMMARY min=1.18 avg=2.55 p50=1.96 p95=7.89 max=11.51
LATENCY_PASS

CONFLICT_ROUNDS 20
CONFLICT_FINAL {"shared":"{\"writer\":\"A\",\"seq\":20,\"value\":\"A-20\"}"}
CONFLICT_PASS

OFFLINE_RECONNECT_MARKER offline-marker-1776490019342
OFFLINE_RECONNECT_PASS

WRITE_OK document=tree:persistence-restart-1776490008025-76172
WRITE_MARKER persistence-marker-1776490020638
WRITE_BYTES 238
COLLAB_SUITE restarting backend for persistence-read check
Loaded Y.Doc snapshot from DB documentName=tree:persistence-restart-1776490008025-76172 bytes=273
READ_OK document=tree:persistence-restart-1776490008025-76172
READ_MARKER persistence-marker-1776490020638
READ_BYTES 238

COLLAB_SUITE_PASS
```

## High-Round Stress Evidence

Latency was rerun with a higher `ROUNDS` value:

```text
ROUNDS=200 TREE_ID=member2-latency-stress-20260418 WS_URL=ws://localhost:3002 npm run test:collab:latency

LATENCY_ROUNDS 200
LATENCY_SUMMARY min=0.72 avg=1.56 p50=1.35 p95=2.63 max=5.63
LATENCY_THRESHOLD max_p95=200
LATENCY_PASS
```

Conflict convergence was rerun with a higher `ROUNDS` value:

```text
ROUNDS=200 TREE_ID=member2-conflict-stress-20260418 WS_URL=ws://localhost:3002 npm run test:collab:conflict

CONFLICT_ROUNDS 200
CONFLICT_FINAL {"shared":"{\"writer\":\"A\",\"seq\":200,\"value\":\"A-200\"}"}
CONFLICT_PASS
```

Offline reconnect was also rerun independently:

```text
TREE_ID=member2-offline-reconnect-20260418 WS_URL=ws://localhost:3002 npm run test:collab:offline-reconnect

OFFLINE_RECONNECT_MARKER offline-marker-1776490128552
OFFLINE_RECONNECT_PASS
```

## Interpretation

The collaboration layer meets the current realtime NFR target because the measured p95 latency remains far below the `200ms` threshold, even at `ROUNDS=200`. The restart recovery proof confirms that Yjs updates are persisted to PostgreSQL and restored after the HocusPocus backend process restarts.
