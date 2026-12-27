# Skill Tree Tracker · API

[English guide](../README.md) · [中文指南](../README.zh-CN.md) · [Local HTTP examples](api-test.http)

Run `npm run dev:server` from the root after [database setup](../README.md#local-setup). Nest serves HTTP and WebSocket upgrades on one port. Configure the server using [.env.example](.env.example).

| Folder | Responsibility |
| --- | --- |
| `src/auth` | Accounts, authenticated sessions and role checks |
| `src/courses` | Publication, enrollment, classes, personal plans and editing permissions |
| `src/design` | Validated local course kits, drafts, change review, stable lesson and question keys, feedback revisions and publication |
| `src/tree` | Graph writes, cycle checks, per-user eligibility and rollback |
| `src/assessment` | Draft generation, quiz editions, approvals, attempts, retry receipts and grading |
| `src/learning` | Study days, self-checks, recommendations, retired material and private learner records |
| `src/teaching` | Class and edition reports, week filters, mastery sources, first choices and correction cohorts |
| `src/projects` | Per-task drafts, immutable sales briefs, review decisions and the paged class inbox |
| `src/collab` | Authenticated change notifications and presence |
| `prisma` | Versioned migrations and optional demo accounts and classes |
| `test` | Nest HTTP integration tests and upgrade fixtures |

[Bundled materials](../content/courses/) are read from disk. Retain this directory alongside `server/` when running the built application. [Classroom guide / 课堂指南](../docs/classroom.md) · [v1.4](../docs/releases/v1.4.md)

After `db:seed` in a new local development database, `npm run db:classroom` adds the sample cohort. Use `npm run db:projects` separately to add a ready-to-review sales brief class if the demo teacher has no imported Python kit. Append `-- --zh` on the first run for Chinese lesson content. See the [architecture guide](../docs/architecture.md) for ownership and reporting rules.

Use `npm run lint` to check code and `npm run lint:fix` to apply fixes. Run `npm run test:cov -- --runInBand` for unit coverage. Integration tests require their own database. See the [verification guide](../docs/verification.md).
