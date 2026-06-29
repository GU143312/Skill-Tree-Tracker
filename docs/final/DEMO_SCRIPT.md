# Showcase Demo Script (10 Minutes, Final Cut)

## 0:00 - 1:00 Problem + Scope

1. Explain the LMS "visibility gap" and why linear course lists are insufficient.
2. State product scope: DAG learning path + collaboration + adaptive assessment.

## 1:00 - 3:00 Core DAG Workflow

1. Teacher logs in and opens official course tree.
2. Add node and edge; show cycle rejection (`400 Circular dependency detected` behavior).
3. Show node status transitions (`locked` / `available` / `mastered`).

## 3:00 - 4:30 Role and Permission Model

1. Student opens official tree (read-only path).
2. Student forks course into personal branch and edits personal tree.
3. Mention optional teacher-granted student edit permission on official tree.

## 4:30 - 6:00 Real-time Collaboration + Persistence

1. Open two clients and edit same tree simultaneously.
2. Show presence/status and synchronized updates.
3. Mention Yjs persistence verification (`test:yjs:write` / `test:yjs:read`).

## 6:00 - 7:45 Assessment Flow

1. Teacher selects node and clicks "Generate assessment".
2. Show draft questions, teacher approval, then student answer flow.
3. Show unlock or scaffold response.
4. Explain graceful fallback path when AI provider is unavailable.

## 7:45 - 8:45 AI Course Draft Flow

1. Trigger "AI 生成课程大纲".
2. Apply generated draft to canvas.
3. Explain that teachers now own both course design and instructor workflows.

## 8:45 - 9:30 Engineering Evidence

1. Show CI file and latest green pipeline.
2. Show latest local validation summary (`docs/final/VALIDATION_RESULTS_2026-04-18.md`).
3. Highlight stability metrics: latency p95, conflict pass, offline reconnect pass.

## 9:30 - 10:00 Limitations + Next Steps

1. Remaining polish: deeper React Flow UX and richer analytics.
2. Final delivery artifacts: report PDF, demo video, release tag.
