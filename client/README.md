# Skill Tree Tracker · Client

[English guide](../README.md) · [中文指南](../README.zh-CN.md)

Run `npm run dev:client` from the root after setup. Vite listens on `http://127.0.0.1:5173`. The defaults in [.env.example](.env.example) point to the local API. The WebSocket URL can be derived from the API URL. Never put model credentials in client variables.

| Folder | Responsibility |
| --- | --- |
| `src/components` | Application screens and panels |
| `src/features/graph` | Authoritative graph refreshes, local moves, imports, version history and dependencies |
| `src/features/assessment` | Quiz types and atomic manual editing |
| `src/lib` | HTTP, language preferences and shared graph types |

Run `npm test`, `npm run lint` and `npm run build` in this folder. The root [browser suite](../tests/browser) also exercises the production client and API together.
