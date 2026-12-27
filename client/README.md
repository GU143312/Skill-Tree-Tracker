# Skill Tree Tracker · Client

[English guide](../README.md) · [中文指南](../README.zh-CN.md)

Run `npm run dev:client` from the root after setup. Vite listens on `http://127.0.0.1:5173`. The defaults in [.env.example](.env.example) point to the local API. The WebSocket URL can be derived from the API URL. Never put model credentials in client variables.

| Folder | Responsibility |
| --- | --- |
| `src/App.tsx` | Session restore, retry and sign-out |
| `src/components` | Login, course dashboard, workspace and assessment entry points |
| `src/features/dashboard` | Shared navigation, filters, paging and responsive layout |
| `src/features/learning` | Weekly progress, daily activity, lesson resources, versioned self-checks, goals, review and private drafts |
| `src/features/design` | Course kits, schedule, draft recovery, preview, validation and publication review |
| `src/features/teaching` | Roster, settings drafts, mastery matrix, corrections, scope filters, CSV and offline reports |
| `src/features/projects` | Sales brief editor, preview and receipts, instructor inbox, version comparison and rubric review |
| `src/features/graph` | Authoritative graph refreshes, local moves, imports, version history and dependencies |
| `src/features/assessment` | Quiz editing, draft review and ungraded practice |
| `src/lib` | HTTP, language preferences and shared graph types |

[Classroom guide / 课堂指南](../docs/classroom.md) · [v1.4](../docs/releases/v1.4.md)

The client reads progress for the signed-in viewer. Keep private study state out of the shared Yjs change channel. See [how updates work](../docs/architecture.md#editing-and-recovery).

Run `npm test`, `npm run lint` and `npm run build` in this folder. The root [browser suite](../tests/browser) also exercises the production client and API together.
