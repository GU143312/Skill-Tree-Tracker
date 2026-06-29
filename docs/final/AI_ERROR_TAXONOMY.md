# AI Error Taxonomy

This appendix defines how backend assessment generation classifies provider
failures and how the product degrades gracefully during demos and validation.

## Runtime Policy

The assessment service supports Claude-primary/Gemini-fallback or
Gemini-primary/Claude-fallback execution. If both providers are unavailable or
return unusable content, the backend returns contextual `mock` or
`manual-fallback` questions instead of blocking the learner flow.

## Error Categories

| Category | Typical Signal | Backend Handling | User-Facing Outcome | Evidence |
| --- | --- | --- | --- | --- |
| Missing configuration | No provider API key is set | Skip external provider call | Contextual mock/manual fallback question | `server/test/setup-e2e.ts`, `server/src/assessment/assessment.service.spec.ts` |
| Authentication or authorization | 401/403 from provider or proxy | Try secondary provider if configured; otherwise fallback | Manual mode warning with recoverable path | `server/src/assessment/assessment.service.ts` |
| Rate limit or quota | 429 or provider quota response | Try secondary provider; otherwise fallback | Assessment remains usable without AI dependency | `server/src/assessment/assessment.service.ts` |
| Timeout or network failure | request timeout, DNS/TLS failure, connection reset | Catch provider error and attempt fallback chain | Warning plus generated fallback content | `server/src/assessment/assessment.service.spec.ts` |
| Model or endpoint mismatch | 404/400 model error or proxy model id mismatch | Treat as provider failure and fallback | Report/demo can explain model id configuration | `server/.env.example` |
| Invalid JSON/schema mismatch | Provider returns non-JSON or wrong shape | Validate with Zod; reject invalid payload; fallback | Draft generation continues with safe schema | `server/src/assessment/assessment.schema.ts` |

## Report Language

Recommended final report wording:

> AI assessment generation is best-effort and never a single point of failure.
> The backend validates all provider responses with schema checks, tries the
> configured fallback provider when possible, and returns manual/mock fallback
> questions when external services are unavailable.

## Demo Notes

1. Normal path: configure a provider key and show generated draft questions.
2. Fallback path: unset provider keys or use test configuration, then show that
   assessment generation still returns usable questions with a warning.
3. Teacher review path: generated draft questions must be approved before
   students can answer them.
