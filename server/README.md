# Skill Tree Tracker · API

[English guide](../README.md) · [中文指南](../README.zh-CN.md) · [Local HTTP examples](api-test.http)

Run `npm run dev:server` from the root after [database setup](../README.md#local-setup). Nest serves HTTP and WebSocket upgrades on one port. Configure the server using [.env.example](.env.example).

| Folder | Responsibility |
| --- | --- |
| `src/auth` | Accounts, authenticated sessions and role checks |
| `src/courses` | Publication, enrollment, classes, personal plans and editing permissions |
| `src/tree` | Graph writes, cycle checks, per-user eligibility and rollback |
| `src/assessment` | Draft generation, quiz editions, approvals, attempts and grading |
| `src/learning` | Current study activity, recommendations, goals, notes, bookmarks and mistakes |
| `src/teaching` | Edition-aware reports, participation and first-try counts |
| `src/collab` | Authenticated change notifications and presence |
| `prisma` | Versioned migrations and optional demo accounts and classes |
| `test` | Nest HTTP integration tests and upgrade fixtures |

After `db:seed` in a new local development database, `npm run db:classroom` adds the sample cohort. Append `-- --zh` on the first run for Chinese lesson content. See the [architecture guide](../docs/architecture.md) for ownership and reporting rules.

Use `npm run lint` to check code and `npm run lint:fix` to apply fixes. Run `npm run test:cov -- --runInBand` for unit coverage. Integration tests require their own database. See the [verification guide](../docs/verification.md).
