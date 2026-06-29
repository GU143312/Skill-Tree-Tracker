# AI Evidence and Failure Handling (Member 3)

Date: April 18, 2026  
Branch: `codex/member3-ai-evidence-final-report`

## 1) AI Two-Path Evidence for Final Report

### A. Normal generation path (primary provider success)

Evidence source:

- `server/src/assessment/assessment.service.spec.ts`
- test case: `uses Claude when AI_PROVIDER=claude and ANTHROPIC_API_KEY is configured`
- test result: PASS

Observed behavior:

1. Teacher requests assessment generation.
2. Backend selects Claude first (`AI_PROVIDER=claude`).
3. Claude returns valid structured JSON.
4. Backend persists draft questions and returns `generationMode='ai'`.

### B. Failure fallback path (manual/mock continuity)

Evidence sources:

- `server/src/assessment/assessment.service.spec.ts`
- test case: `falls back to Gemini when Claude fails but GEMINI_API_KEY is available` (503 case)
- test case: `falls back to Gemini when Claude returns 401 auth error and GEMINI_API_KEY is available` (auth case)
- test case: `returns manual fallback when Claude request times out and no backup key is available` (timeout case)
- test case: `returns contextual mock questions when no AI provider key is configured` (no-key case)
- test result: all PASS

Observed behavior:

1. If primary provider fails but secondary provider is available, backend retries and still returns `generationMode='ai'`.
2. If providers are unavailable/invalid/timeout and no valid backup exists, backend returns `generationMode='manual-fallback'`.
3. If no provider key is configured, backend returns contextual `generationMode='mock'`.

This guarantees "non-blocking teaching workflow": instructors can proceed with manual questions and students are not blocked by provider failures.

## 2) AI Exception Handling Statement (Report-ready paragraph)

The AI orchestration layer adopts a provider-priority fallback strategy. For each generation request, the backend tries providers in order (`claude -> gemini` or `gemini -> claude`, based on `AI_PROVIDER`). Non-2xx responses (for example HTTP 503 service overload and HTTP 401 authentication errors), schema-invalid payloads, and request timeouts are treated as recoverable provider failures. When a secondary provider key exists, the request is retried on the secondary provider. When no secondary provider is available, the system degrades to `manual-fallback` (for assessment generation) or `mock` draft generation (for course draft) so the teaching flow continues without interruption. This design ensures graceful degradation rather than hard failure.

For team-wide AI access, the provider key should be configured only on a shared
backend deployment. Other teammates can run the frontend locally with
`VITE_API_BASE_URL` pointing to that backend, so they can exercise real AI
generation without receiving or uploading the provider key. See
`docs/final/AI_TEAM_ACCESS.md`.

## 3) Configuration Consistency Baseline

Keep these aligned:

1. `README.md`
2. `server/.env.example`
3. deployment environment variables

Recommended production baseline:

- `AI_PROVIDER=claude`
- `ANTHROPIC_BASE_URL=https://api.anthropic.com` (or proxy host root)
- `ANTHROPIC_MODEL=claude-opus-4.5`
- `AI_REQUEST_TIMEOUT_MS=15000`
- `GEMINI_MODEL=gemini-2.5-flash`

Implementation notes:

- backend always calls `${ANTHROPIC_BASE_URL}/v1/messages`
- if user mistakenly sets base URL ending with `/v1`, backend normalizes it
- Claude requests send both `x-api-key` and `Authorization: Bearer` for proxy compatibility
