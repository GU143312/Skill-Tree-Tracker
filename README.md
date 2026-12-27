# Skill Tree Tracker

[简体中文](README.zh-CN.md) · [v1.2 release notes](docs/releases/v1.2.md) · [Verification and upgrades](docs/verification.md) · [Development guide](docs/architecture.md)

Skill Tree Tracker turns a course into a map of lessons and prerequisites. Choose a goal to see what you can study next. Teachers can plan lessons, review questions and see which concepts are holding a class back.

![A student revisits a missed question on a six-lesson Python skill tree](docs/images/en-graph.png)

## What you can do in v1.2

| As a learner | As a teacher |
| --- | --- |
| Resume a lesson, follow a goal and jump to missing prerequisites. Use the keyboard-friendly list or the map. | Build a course, publish it to all students or limit it to a roster. Organise classes and set target dates. |
| Retry a missed question with a hint. Review the explanation after passing and practise again without changing your grade. | Write questions in a batch, revise generated drafts and publish a complete edition. Decide whether a new edition requires a retake. |
| Keep private notes and bookmarks. Fork the course structure into an editable personal plan with separate progress. | Compare classes and saved editions, inspect common wrong answers and download a UTF-8 grade report. |

The [v1.1 update](docs/releases/v1.1.md) introduced individual mastery, recoverable course versions and coordinated editing. The map is shared. Grades, notes and study goals belong to one account. Moving a lesson as a read-only viewer changes just that view.

[Learning home](docs/images/en-learning.png) · [Class report](docs/images/en-teaching.png) · [Mobile lesson](docs/images/en-lesson.png)

## Local setup

Use Node.js 24, npm and PostgreSQL 15. Docker Compose is optional. The application works locally with both model keys empty. Installation needs the packages in the lockfiles.

1. From the repository root, run `npm run setup`. It installs the root, server and client packages and generates Prisma Client.
2. Copy [server/.env.example](server/.env.example) to `server/.env`. Leave any existing local configuration in place. For a new database matching the example, run `docker compose up -d db`. If you already have PostgreSQL, set `DATABASE_URL` to your development database.
3. Once the database is ready, run the following in the first terminal. For an existing database, read the [upgrade guide](docs/verification.md#upgrading-an-existing-database) before migrating and skip demo seeding.

```sh
npm run db:migrate
npm run db:seed
npm run db:classroom
npm run dev:server
```

4. Run `npm run dev:client` in a second terminal and open [Skill Tree Tracker](http://127.0.0.1:5173). Check [database readiness](http://127.0.0.1:3001/health) and [collaboration status](http://127.0.0.1:3001/collab) if needed.

The [client defaults](client/.env.example) connect to the local API and its WebSocket endpoint. Set a private, stable `JWT_SECRET` in the server environment to keep sessions across restarts. Development uses a temporary key when it is blank.

## Try both roles

The optional `db:seed` step adds a six-lesson Web Development Bootcamp. The optional `db:classroom` step adds two more courses, including a Python class with synthetic results. Run `npm run db:classroom -- --zh` **instead of** the English sample command for Chinese lessons. The first run determines the sample language. Rerunning leaves existing work intact.

| Local demo account | Email | Password |
| --- | --- | --- |
| Teacher | `teacher@example.com` | `teacher123` |
| Student | `student@example.com` | `student123` |

Open separate browser profiles for the two roles. In **Data analysis with Python**, start with the teacher’s **Manage** view. The sample has 8 learners, 7 started, 2 finished and 22 correct first tries out of 31. As the student, retry **Group & aggregate**, then practise the corrected question. Refresh the teacher report to see the extra graded attempt and the unchanged first-try count.

Local outline and quiz templates are examples for teachers to revise. Preview the schedule, prerequisites and affected content before importing. Replacing a tree saves a checkpoint and keeps earlier attempts associated with the original lessons.

## Repository map

| Path | What lives here |
| --- | --- |
| [client/](client/) | React, TypeScript, Vite and React Flow. Features are grouped by workflow. |
| [server/](server/) | NestJS, Prisma, PostgreSQL, Hocuspocus and local sample data |
| [tests/browser/](tests/browser/) | Production-client workflows in isolated browser sessions |
| [docs/](docs/) | [Architecture](docs/architecture.md), [verification](docs/verification.md), [release history](docs/releases/) and [historical material](docs/archive/) |
| [.github/workflows/ci.yml](.github/workflows/ci.yml) | Checks for pull requests and the main branch |

Run `npm run lint`, `npm test` and `npm run build` from the root. The [test guide](docs/verification.md) covers the separate test database, browser journeys, collaboration checks and `npm run benchmark:learning`. No external model or hosted deployment is required.
