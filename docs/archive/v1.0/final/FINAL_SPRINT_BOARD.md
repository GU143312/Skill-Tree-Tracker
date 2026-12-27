# Final Sprint Board (April 18 to Submission Day)

Objective: close remaining gaps against instructor rubric and finalize submission package.

## Member 1 (Backend Core, Algorithms, DB)

### Already done

- DAG validation and edge write protection
- recursive query support and fuzz/concurrency tests
- backend coverage gate and e2e baseline
- e2e validation run is clean from the previous `pg` concurrent query deprecation warning
- backend architecture/data-flow appendix prepared
- AI provider error taxonomy prepared with Member 3 handoff language

### Remaining

No code-blocking Member 1 items remain. Final report integration still needs the
team to paste/link the appendix materials into the submission document.

### Acceptance

- no major warning during validation run
- final report section "Architecture & Key Decisions" includes backend rationale
- appendix can reference `docs/final/BACKEND_ARCHITECTURE.md` and `docs/final/AI_ERROR_TAXONOMY.md`

## Member 2 (Realtime Sync, Yjs/HocusPocus)

### Already done

- HocusPocus integration + persistence path
- conflict/offline/latency scripted suite
- CI collaboration job
- final appendix evidence with `LATENCY_PASS`, `CONFLICT_PASS`, `OFFLINE_RECONNECT_PASS`, `WRITE_OK`, and `READ_OK`
- restart recovery screenshot-style artifact
- high-round stress logs with `ROUNDS=200`

### Remaining (estimated 1.0 day)

1. Paste `docs/final/MEMBER2_COLLAB_APPENDIX.md` into the final report appendix.
2. Add `docs/final/evidence/member2/restart-recovery-demo.svg` as the restart recovery screenshot.
3. Include the high-round stress logs as backup evidence for Q&A.

### Acceptance

- appendix includes latency/conflict/offline/persistence evidence
- NFR section contains measurable values and pass criteria

## Member 3 (AI + Assessment Workflow)

### Already done

- Claude/Gemini provider orchestration with fallback
- draft/approve/answer workflow
- manual fallback path and schema validation

### Remaining (estimated 1.5-2.0 days)

1. Finalize provider configuration guide in report (official API vs proxy model IDs).
2. Capture one successful AI generation case and one fallback case for appendix.
3. Polish prompt and response examples in final report.

### Acceptance

- report clearly documents "normal + fallback" AI paths
- demo reliably shows at least one success path end-to-end

## Member 4 (Frontend + DevOps + Delivery)

### Already done

- React Flow canvas workflow + assessment panel integration
- frontend tests and build in CI
- final docs scaffolding

### Remaining (estimated 1.0-1.5 days)

1. Final UI polish pass (labels, consistency, demo-ready state).
2. Produce 2-4 minute demo video and final slide deck.
3. Prepare release/tag + final packaging execution.

### Acceptance

- demo video exported
- release checklist fully checked
- final tag and release created

## Team-wide Final Gate (must all be true)

1. All commands in `docs/final/RELEASE_CHECKLIST.md` pass.
2. Final report PDF, demo video, and evidence appendix are complete.
3. Tag `v1.0.0-final` exists on `main` and release note is published.
