# AI Team Access Plan

## Problem

Only the teammate who owns the provider API key can run real AI generation when
everyone runs a separate local backend. Other team members correctly fall back
to offline/mock/manual question generation because their backend process has no
provider key.

## Decision

Use a shared backend as the AI gateway. The provider key lives only in backend
environment variables on the shared backend deployment. The frontend never
receives the provider key and never calls Claude/Gemini directly.

## Team Workflow

1. Deploy the backend with PostgreSQL and the AI provider environment variables:

```bash
AI_PROVIDER=claude
ANTHROPIC_API_KEY=<set in deployment secret manager>
ANTHROPIC_BASE_URL=https://api.anthropic.com
ANTHROPIC_MODEL=claude-opus-4.5
GEMINI_API_KEY=<optional fallback key>
GEMINI_MODEL=gemini-2.5-flash
JWT_SECRET=<deployment secret>
DATABASE_URL=<deployment database url>
```

2. Deploy the client, or run it locally with:

```bash
cd client
cp .env.example .env.local
```

3. Set the local client to the shared backend:

```bash
VITE_API_BASE_URL=https://your-shared-backend.example.com
VITE_HOCUSPOCUS_URL=wss://your-shared-collab.example.com
```

4. Run the client:

```bash
npm run dev
```

## Security Rules

- Never commit `.env` files with provider keys.
- Never add provider keys to `client/.env*`, because Vite exposes client env
  values to the browser bundle.
- Rotate the provider key if it appears in a screenshot, log, commit, or chat.
- Keep the AI key behind authenticated backend endpoints; users should log in
  through the normal app flow.

## Demo Fallback

If the shared backend is unavailable, the app still supports offline-safe
behavior:

- assessment generation returns contextual `mock` questions when no provider key
  exists
- provider failures degrade to `manual-fallback` where applicable
- teachers can use the manual editor to create questions without any provider
  key
