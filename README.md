# Skill Tree Tracker

**English** · [简体中文](README.zh-CN.md) · [v1.4 notes](docs/releases/v1.4.md) · [Classroom guide](docs/classroom.md) · [Tests and upgrades](docs/verification.md) · [Architecture](docs/architecture.md)

Skill Tree Tracker is a local learning platform. Learners follow prerequisites, practise and revisit mistakes. Instructors can open a frequently missed question, improve its hint and see who still needs help. **v1.4** keeps partial progress during feedback edits and adds an optional final project with a revision history.

![An instructor compares two sales briefs. A missing region accounts for the difference between ¥1,080 and ¥1,150.](docs/images/v1.4/en-project-compare.png)

[Weekly progress](docs/images/v1.3/en-progress.png) · [Course design](docs/images/v1.3/en-design.png) · [Daily activity](docs/images/v1.3/en-activity.png) · [Mastery matrix](docs/images/v1.3/en-matrix.png) · [Correction details](docs/images/v1.4/en-correction-detail.png)

## A project you can teach

Why is the regional sales total ¥70 below the ledger? Students trace the discrepancy to one paid order, explain a missing region and submit a revised brief. The [starter guide](content/courses/python-orders/guide.md) includes three warm-up questions and a glossary.

| Course kit | Student work |
| --- | --- |
| [Python data analysis](content/courses/python-orders/) · 4 × 90 min | Clean 18 synthetic rows from [orders.csv](content/courses/python-orders/orders.csv), reconcile 13 valid orders, plot the regions and write a [one-page report](content/courses/python-orders/report.md). 12 lessons and 24 quiz questions. |
| [SQL library lab](content/courses/library-joins/) · 35 min | Join three tables in [SQLite](content/courses/library-joins/library.sql). Explain how two books can appear in three loans. One lesson and two questions. |

The interface supports English and Simplified Chinese. Both course kits are written in Chinese. Code, charts and source files stay on the learner's machine. Only the sales brief's text and key figures are submitted. Quiz mastery, private self-assessment and teacher marks are independent.

## Local setup

Use Node.js 24, npm and PostgreSQL 15. Docker Compose is optional. With dependencies installed and the database running, leave model keys blank. The learning, reporting and project workflows run locally.

1. From the repository root, run `npm run setup`. It installs all three lockfiles and generates Prisma Client.
2. For a first setup, copy [server/.env.example](server/.env.example) to `server/.env`. Keep existing configuration. Start the example database with `docker compose up -d db` or set `DATABASE_URL` to a local PostgreSQL database.
3. **Existing course records?** [Back up and rehearse the upgrade](docs/verification.md#upgrading-an-existing-database) before running migrations. Skip all demo commands. For a **new demo database**, use the following commands in one terminal.

```sh
npm run db:migrate
npm run db:seed
npm run db:classroom
npm run db:projects
npm run dev:server
```

4. In another terminal, run `npm run dev:client`. Open [Skill Tree Tracker](http://127.0.0.1:5173). Check [database readiness](http://127.0.0.1:3001/health) and [collaboration](http://127.0.0.1:3001/collab) if needed.

The [client defaults](client/.env.example) use HTTP and WebSocket on port 3001. A blank `JWT_SECRET` produces a temporary development key. Set a private stable value to preserve sessions across restarts.

## Try both roles

The three demo commands are optional. `db:seed` creates a six-lesson Web course and these local accounts. Open separate browser profiles to use both roles. For a fresh course with your own accounts, run only the migration and start the app, then register a teacher and a student.

| Role | Demo email | Demo password |
| --- | --- | --- |
| Teacher | `teacher@example.com` | `teacher123` |
| Student | `student@example.com` | `student123` |

**Review an existing brief.** `db:projects` adds **Order brief · project demo**. Open **Manage → Final projects**. Two learners share the same display name. Use their course codes to distinguish them. Open the pending review to compare versions 1 and 2. The demo student owns the other brief, which has been returned. Sign in as that student to revise it, then review the rubric and confirm the chart and script in class. The seed skips an existing Python kit owned by the demo teacher.

**Follow one correction.** `db:classroom` adds a separate six-lesson Python class and a database sample. Open **Data analysis with Python → Manage → Lessons & questions → Group & aggregate**. The class starts at 2 of 8 finished, 22/31 first answers correct and 37 graded attempts. As the student, correct the outstanding aggregation question and practise. Refresh as the teacher. The counts become **4 first misses, 3 corrected and 1 outstanding**. Attempts reach 38. First answers remain 22/31.

![Before correction, four learners initially missed the question and two still need help](docs/images/v1.4/en-corrections.png)

**Teach your own course.** With a new instructor account, import *Python 数据分析实战 · 从订单到销售报告* under **Course kits**. Reopening the same kit keeps that instructor's work. In lesson 12, optionally select **Enable final brief submissions**. Preview, review and publish. Enroll your student, then follow the [classroom walkthrough](docs/classroom.md#optional-sales-brief). With submissions disabled, the class can still complete the project locally.

For Chinese sample data, append `-- --zh` to `npm run db:classroom` and `npm run db:projects` on their first runs. Rerunning either preserves existing work.

## What changed in v1.4

| Workflow | Behaviour |
| --- | --- |
| Improve a lesson | Reordering questions and editing hints, explanations, difficulty or teaching targets retain graded work. Changing the scoring rules shows affected question numbers and learner counts before publication. |
| Resume learning | Switch between weekly progress, a 7- or 28-day activity view and the exact missed question. Tabs refresh on reconnect. A retried submission can reuse its receipt. Unsaved notes and checks stay available within the open workspace during course edits. |
| Report outcomes | Filter by class, edition and week. Inspect correction lists and export grades, mastery or choices to CSV. Historical quizzes use current class membership. Download an HTML report to preserve the selected roster and results at that moment. |
| Submit a sales brief | Save a private draft, preview a fixed version and respond to instructor feedback. The instructor can return the work or approve a revision. This pilot is off by default and limited to the original orders kit. |
| Recover work | Restore confirmations bind to one checkpoint. Published courses must keep at least one lesson. Oversized design drafts pause saving and offer a private JSON download for manual recovery. |

## Repository map

| Path | Contents |
| --- | --- |
| [client/](client/README.md) | React, Vite and React Flow. Learning, design, graph, reports and project review. |
| [server/](server/README.md) | NestJS, Prisma, PostgreSQL and Hocuspocus. [Local HTTP examples](server/api-test.http). |
| [content/courses/](content/courses/) | Original course kits, synthetic data and local exercises. |
| [tests/browser/](tests/browser/) · [tests/content/](tests/content/) | Browser workflows and independent teaching examples. |
| [docs/](docs/README.md) | Classroom guide, API, [release history](docs/releases/) and [archive](docs/archive/). |

Run `npm run lint`, `npm test` and `npm run build` from the root. With a disposable test database, `npm run test:classroom` checks the sample figures, the full course and the optional project demo. See the [verification guide](docs/verification.md) for HTTP, browser and collaboration suites, material checks, benchmarks and [CI](.github/workflows/ci.yml).
