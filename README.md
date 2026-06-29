team name: EX1-Team-3
section: EX1
members: Liu Chang, Gu Lantian, Wang Minglei, Zhang Peng

# Skill Tree Tracker Pro

[![CI Pipeline](https://github.com/BSAI301/course-project-ex1-team-3/actions/workflows/ci.yml/badge.svg)](https://github.com/BSAI301/course-project-ex1-team-3/actions/workflows/ci.yml)

Skill Tree Tracker Pro is a collaborative learning-path platform where course knowledge is modeled as a directed acyclic graph (DAG). Teachers can manage official skill trees, students can view or edit them when permitted, and AI-assisted assessments can be generated, reviewed, and used in the learning workflow.

This README focuses on the items required for setup, installation, configuration, running, and testing. More detailed final-report evidence is stored under [`docs/final/`](docs/final/).

## Contents

1. [Demo Video](#demo-video)
2. [Tech Stack](#tech-stack)
3. [System Architecture](#system-architecture)
4. [Prerequisites](#prerequisites)
5. [Repository Structure](#repository-structure)
6. [Configuration](#configuration)
7. [Installation](#installation)
8. [Running the Project](#running-the-project)
9. [Testing](#testing)
10. [Demo Accounts](#demo-accounts)
11. [Production / Railway Notes](#production--railway-notes)
12. [Troubleshooting](#troubleshooting)
13. [Useful Documentation](#useful-documentation)

## Demo Video

Final demo video: [EX1-Team-3 Demo Video](https://drive.google.com/file/d/1vy-vQgbcXAQBXatU478RfAKCS-87TGBy/view?usp=sharing)

The video gives a short walkthrough of the main workflow before reviewers run the project locally.

## Tech Stack

- Frontend: React 19, TypeScript, Vite, React Flow, Yjs, HocusPocus provider
- Backend: NestJS 11, TypeScript, Prisma 7, PostgreSQL 15, HocusPocus server
- Testing: Jest, Supertest, Vitest, Testing Library, custom collaboration scripts
- CI: GitHub Actions with backend, frontend, and collaboration jobs
- Deployment: Railway backend and Railway PostgreSQL

## System Architecture

```mermaid
flowchart LR
  User["Teacher / Student Browser"] --> Client["Client (React + Vite)"]
  Client -->|"REST API"| API["NestJS API Server"]
  Client -->|"WebSocket /collab"| Collab["HocusPocus Collaboration"]
  API --> Prisma["Prisma ORM"]
  Prisma --> DB["PostgreSQL"]
  API --> AI["AI Providers (Claude / Gemini)"]
  Collab --> YStore["Yjs Persistence"]
  YStore --> DB
  CI["GitHub Actions CI"] --> API
  CI --> Client
  API -. production .-> Railway["Railway Backend"]
  DB -. production .-> RailwayDB["Railway PostgreSQL"]
```

## Prerequisites

- Node.js `24.x` recommended
- npm `11+`
- Docker Desktop installed and running, or a local PostgreSQL 15 installation
- Git

For the simplest local database setup, start Docker Desktop first, then run:

```bash
docker compose up -d db
```

Optional pgAdmin:

```bash
docker compose up -d pgadmin
```

## Repository Structure

```text
.
|- client/                  # React + Vite frontend
|- server/                  # NestJS + Prisma backend
|- docs/final/              # final evidence, diagrams, validation notes
|- docker-compose.yml       # local PostgreSQL + optional pgAdmin
`- README.md
```

## Configuration

Unless noted otherwise, the commands in this README work on Windows, macOS, and Linux.
The main shell-specific difference is copying environment files:

- macOS / Linux: use `cp`
- Windows PowerShell: use `Copy-Item`

### Backend Environment

Create `server/.env` from the example file:

macOS / Linux (`bash` / `zsh`):

```bash
cd server
cp .env.example .env
```

Windows PowerShell:

```powershell
cd server
Copy-Item .env.example .env
```

Important fields in `server/.env`:

```env
DATABASE_URL="postgresql://admin:password123@localhost:5432/skill_tree_dev?schema=public"
NODE_ENV="development"
JWT_SECRET="skill-tree-demo-secret-change-me"
JWT_TTL_SECONDS="43200"

AI_PROVIDER="claude"
ANTHROPIC_API_KEY="your-claude-or-proxy-key"
ANTHROPIC_BASE_URL="https://ai.irobotx.top"
ANTHROPIC_MODEL="claude-opus-4.7"
GEMINI_API_KEY="your-gemini-or-proxy-key"
GEMINI_MODEL="gemini-2.5-flash"

```

AI keys are optional for local development. If no provider key is configured, the backend falls back to safe mock/manual-supported behavior for assessment generation.

### Frontend Environment

Create `client/.env.local` from the example file:

macOS / Linux (`bash` / `zsh`):

```bash
cd client
cp .env.example .env.local
```

Windows PowerShell:

```powershell
cd client
Copy-Item .env.example .env.local
```

For local full-stack development:

```env
VITE_API_BASE_URL=http://127.0.0.1:3001
VITE_HOCUSPOCUS_URL=ws://127.0.0.1:3001/collab
```

For frontend-only work against the shared Railway backend:

```env
VITE_API_BASE_URL=https://course-project-ex1-team-3-production.up.railway.app
VITE_HOCUSPOCUS_URL=wss://course-project-ex1-team-3-production.up.railway.app/collab
```

Use the Railway option when you want to share the deployed backend and AI configuration without putting API keys on each teammate's machine.

## Installation

The commands in this section are cross-platform and can be run in Windows, macOS, or Linux terminals.

Install backend dependencies:

```bash
cd server
npm install
npm run prisma:generate
```

Install frontend dependencies:

```bash
cd client
npm install
```

## Running the Project

All commands below are cross-platform. The only platform-specific step is how you create `.env` files, as shown in the Configuration section above.

### Option A: Local Full Stack

1. Start PostgreSQL:

```bash
docker compose up -d db
```

2. Apply migrations and seed demo data:

```bash
cd server
npx prisma migrate deploy
npx tsx prisma/seed.ts
```

3. Start the backend:

```bash
cd server
npm run start:dev
```

Backend URLs:

- REST API: `http://127.0.0.1:3001`
- Health check: `http://127.0.0.1:3001/health`
- Collaboration WebSocket: `ws://127.0.0.1:3001/collab`

4. Start the frontend in a second terminal:

```bash
cd client
npm run dev
```

Frontend URL:

- `http://127.0.0.1:5173`

### Option B: Frontend Only with Shared Railway Backend

Use this option if you only need to run the frontend and connect to the team's deployed backend:

macOS / Linux (`bash` / `zsh`):

```bash
cd client
cp .env.example .env.local
npm install
npm run dev
```

Windows PowerShell:

```powershell
cd client
Copy-Item .env.example .env.local
npm install
npm run dev
```

Make sure `client/.env.local` points to:

```env
VITE_API_BASE_URL=https://course-project-ex1-team-3-production.up.railway.app
VITE_HOCUSPOCUS_URL=wss://course-project-ex1-team-3-production.up.railway.app/collab
```

## Testing

### Backend

Run these from `server/`:

```bash
npm run lint
npm run test
npm run test:e2e
npm run test:cov
npm run build
```

The backend test set covers service behavior, DAG cycle rejection, concurrency-safe edge creation, role/permission behavior, e2e API workflows, and coverage reporting.

### Frontend

Run these from `client/`:

```bash
npm run lint
npm run test
npm run build
```

### Collaboration Stability

Run from `server/`:

```bash
npm run test:collab:suite
```

This suite checks collaboration latency, conflict handling, offline reconnect behavior, and persistence-related behavior.
By default it starts an isolated backend on `127.0.0.1:3301` and connects to `ws://127.0.0.1:3301/collab`.

### CI

The GitHub Actions workflow is defined in [`.github/workflows/ci.yml`](.github/workflows/ci.yml). It has three jobs:

- `backend-check`: install, Prisma generate, migrate, seed, lint, unit tests, e2e tests, coverage, build
- `frontend-check`: install, lint, tests, build
- `collaboration-check`: install, Prisma generate, migrate, collaboration stability suite

## Demo Accounts

Created by `server/prisma/seed.ts`:

| Role | Email | Password |
| --- | --- | --- |
| teacher | `teacher@example.com` | `teacher123` |
| student | `student@example.com` | `student123` |

## Production / Railway Notes

Production backend:

- `https://course-project-ex1-team-3-production.up.railway.app`

Health check:

- `GET https://course-project-ex1-team-3-production.up.railway.app/health`

Collaboration endpoint:

- `wss://course-project-ex1-team-3-production.up.railway.app/collab`

Railway secrets, including AI provider keys, are configured in Railway environment variables and must not be committed to the repository.

## Troubleshooting

### Port Already in Use

Backend defaults to port `3001`; frontend defaults to port `5173`.

macOS / Linux example:

```bash
lsof -i :3001
kill <PID>
```

Windows PowerShell example:

```powershell
netstat -ano | findstr :3001
taskkill /PID <PID> /F
```

### Database Connection Failed

If Docker is installed but `docker compose` cannot connect to the Docker engine, start Docker Desktop and wait until it reports that the engine is running.

Check that the database container is running:

```bash
docker compose ps
```

Restart it if needed:

```bash
docker compose up -d db
```

Then rerun migrations:

```bash
cd server
npx prisma migrate deploy
```

### Frontend Cannot Reach Backend

Check `client/.env.local`:

- Local backend: `http://127.0.0.1:3001`
- Railway backend: `https://course-project-ex1-team-3-production.up.railway.app`

After changing `.env.local`, restart `npm run dev`.

## Useful Documentation

- Final evidence and validation materials: [`docs/final/`](docs/final/)
- Demo video: [EX1-Team-3 Demo Video](https://drive.google.com/file/d/1vy-vQgbcXAQBXatU478RfAKCS-87TGBy/view?usp=sharing)
- Backend implementation: [`server/`](server/)
- Frontend implementation: [`client/`](client/)
- CI workflow: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)
- Final report package, if present locally: `final_report/report/`
