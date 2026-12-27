# Skill Tree Tracker

[简体中文](README.zh-CN.md) · [Releases](docs/releases/v1.1.md) · [Verification](docs/verification.md) · [CI](.github/workflows/ci.yml)

Skill Tree Tracker turns a course into a map of lessons and prerequisites. Teachers arrange the map and publish quizzes. Learners can see what to study next and which prerequisites are still missing. Everyone follows the same course with an individual record.

## Version 1.1

- **Learn at your own pace.** A lesson opens when every prerequisite is complete. Pass every current question or mark an unassessed lesson complete. An instructor can pause a lesson.
- **Edit together.** Use the graph or a searchable list. Drag to move, undo or redo a move, or edit text independently. Read-only layout changes stay in the current view.
- **Publish deliberately.** Start in draft, publish to students, then archive. Author a batch of questions or review generated examples. A replacement goes live after the final approval. Choose whether prior mastery carries over.
- **Recover a course.** Preview an outline and its impact before appending or replacing. Restore a named version or an automatic checkpoint. Quiz history remains linked to the original lessons.

## Local setup

Use Node.js 24, npm and PostgreSQL 15. Docker Compose is optional. The client, API and local templates work without hosted services or model keys.

```sh
npm run setup
docker compose up -d db
```

Copy [server/.env.example](server/.env.example) to `server/.env`. With an existing PostgreSQL instance, skip Docker and set `DATABASE_URL` to your database. The client uses [local defaults](client/.env.example). Wait for PostgreSQL to be ready.

```sh
npm run db:migrate
npm run db:seed
npm run dev:server
```

In a second terminal, run `npm run dev:client`. Open [the app](http://127.0.0.1:5173). Check [API health](http://127.0.0.1:3001/health) and [collaboration](http://127.0.0.1:3001/collab) separately. Set a private, persistent `JWT_SECRET` to keep logins across restarts. The development fallback lasts for one server process.

### Try the sample course

The optional seed creates **Web Development Bootcamp** with six lessons. Existing accounts and courses are left intact. Use a fresh development database for these demo credentials.

| Role | Email | Password |
| --- | --- | --- |
| Teacher | `teacher@example.com` | `teacher123` |
| Student | `student@example.com` | `student123` |

Open separate browser profiles. Complete React Basics as the student and check that only that learner advances. As the teacher, save a version before editing the course outline. Unconfigured question and outline generators return local examples for review.

## Development

| Path | Purpose |
| --- | --- |
| [client/](client/) | React, TypeScript, Vite and React Flow |
| [server/](server/) | NestJS HTTP API, Prisma, PostgreSQL and Hocuspocus |
| [tests/browser/](tests/browser/) | Multi-session regression tests in Chrome |
| [docs/](docs/) | [Verification](docs/verification.md), [version notes](docs/releases/v1.1.md) and [historical material](docs/archive/) |

Run `npm run lint`, `npm test` and `npm run build` at the root. Use a disposable database for [integration and browser tests](docs/verification.md). See the [upgrade procedure](docs/verification.md#upgrading-an-existing-database) before migrating an existing course. No public service or live AI provider is required for these checks.
