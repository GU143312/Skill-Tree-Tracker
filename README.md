# Skill Tree Tracker

**English** · [简体中文](README.zh-CN.md) · [v1.3 notes](docs/releases/v1.3.md) · [Classroom guide](docs/classroom.md) · [Upgrade and test](docs/verification.md) · [Architecture](docs/architecture.md)

Skill Tree Tracker is a local learning platform. Students follow a map of prerequisites and see what they can study next. Teachers can trace a common wrong answer back to a lesson, revise it in a private draft and publish it without losing the previous results.

![A learner has finished two weeks and can now study regional sales](docs/images/v1.3/en-progress.png)

[Course design](docs/images/v1.3/en-design.png) · [Daily activity](docs/images/v1.3/en-activity.png) · [Class mastery matrix](docs/images/v1.3/en-matrix.png) · [First-choice errors](docs/images/v1.3/en-misses.png)

## A project you can teach

**v1.3** includes a four-week Python project. Students investigate why regional sales add up to ¥70 less than the total. They clean 18 synthetic order rows, reconcile the figures, plot sales by region and write a one-page report. The [starter guide](content/courses/python-orders/guide.md) includes three warm-up questions and an English glossary.

| Course kit | What students do |
| --- | --- |
| [Python data analysis](content/courses/python-orders/) · 4 × 90 min | Complete 12 lessons and 24 questions. Work from [orders.csv](content/courses/python-orders/orders.csv) to a [reproducible report](content/courses/python-orders/report.md). |
| [SQL library lab](content/courses/library-joins/) · 35 min | Join three tables in [SQLite](content/courses/library-joins/library.sql) and explain why two books appear in three loans. One lesson, two questions. |

Both kits are taught in **Simplified Chinese**. English and Chinese controls are available throughout the workflow. Students run their own code locally. The app records quiz mastery separately from the project checklist and 100-point self-assessment. Teachers review the project in class.

## Local setup

Use Node.js 24, npm and PostgreSQL 15. Docker Compose is optional. With dependencies and the database installed, all core workflows run locally with the model keys blank.

1. Run `npm run setup` from the project root. This installs the three lockfiles and generates Prisma Client.
2. For a new setup, copy [server/.env.example](server/.env.example) to `server/.env`. Keep any existing configuration. Start the example database with `docker compose up -d db` or point `DATABASE_URL` to your local PostgreSQL database.
3. **Upgrading an existing database?** [Back up and rehearse the migration](docs/verification.md#upgrading-an-existing-database). Skip both demo seeds. For a new demo database, run the following once the database is ready.

```sh
npm run db:migrate
npm run db:seed
npm run db:classroom
npm run dev:server
```

4. Run `npm run dev:client` in another terminal. Open [Skill Tree Tracker](http://127.0.0.1:5173). Check [database readiness](http://127.0.0.1:3001/health) and [collaboration](http://127.0.0.1:3001/collab) if needed.

The [client defaults](client/.env.example) connect to port 3001 over HTTP and WebSocket. A blank `JWT_SECRET` gives development sessions a temporary key. Set a private stable value to keep sessions across restarts.

## Try both roles

Use separate browser profiles. The optional `db:seed` command creates a six-lesson Web course and these local accounts. You can also register your own accounts and skip both seeds.

| Role | Demo email | Demo password |
| --- | --- | --- |
| Teacher | `teacher@example.com` | `teacher123` |
| Student | `student@example.com` | `student123` |

**Teach the new project.** As the teacher, open **Course kits → Import kit** for *Python 数据分析实战 · 从订单到销售报告*. Use **Preview** to check a new learner, completed prerequisites or an incorrect answer. Select **Review & publish → Confirm publication**. Reopening the kit keeps local edits. As the student, open **View Official Tree**, choose lesson 01 and download the starter files. By week three, compare the regional totals against individual orders in lesson 07.

**Explore a class with existing results.** The optional `db:classroom` step adds a separate six-lesson Python sample and a database sample. Use `npm run db:classroom -- --zh` on the first run for Chinese samples. Reruns preserve existing work. In **Data analysis with Python → Manage**, the simulated class starts at **2/8 finished, 22/31 correct first tries and 37 graded attempts**. Retry the missed aggregation question as the demo student. Practice leaves the new total at 38 and first tries at 22/31.

## What changed in v1.3

| For students | For teachers |
| --- | --- |
| Choose an official or personal path. Jump from weekly progress to an available lesson or inspect missing prerequisites. | Start with a blank course, a kit or a copy of your published content. Schedule lessons, edit questions, preview and check changes before release. |
| Review 7 or 28 days of activity. Retry mistakes from one course or open all courses from the navigation bar. Practise after passing. | Filter by class, edition and week. Compare mastery counts, inspect first choices and open a revision draft. Export students, mastery or choices to CSV. |
| Keep goals, notes, bookmarks and self-checks private. Recover notes from retired lessons. | Resolve draft conflicts, choose carry-over or retake for changed quizzes and preview a restore. Earlier submissions remain linked to their questions. |

## Repository map

| Path | Contents |
| --- | --- |
| [client/](client/README.md) | React, Vite and React Flow. Learning, course design, graph and reporting views. |
| [server/](server/README.md) | NestJS, Prisma, PostgreSQL and Hocuspocus. [Local HTTP examples](server/api-test.http). |
| [content/courses/](content/courses/) | Original lesson manifests, quizzes, synthetic data and local exercises. |
| [tests/browser/](tests/browser/) · [tests/content/](tests/content/) | Browser workflows and independent checks of the teaching examples. |
| [docs/](docs/) | Classroom guide, API, migration checks, [release history](docs/releases/) and [archive](docs/archive/). |

Run `npm run lint`, `npm test` and `npm run build` from the root. With a disposable test database, use `npm run test:classroom` to verify both the sample figures and a complete 12-lesson journey. The [verification guide](docs/verification.md) covers the HTTP, browser and collaboration suites, the two benchmarks and [CI](.github/workflows/ci.yml).
