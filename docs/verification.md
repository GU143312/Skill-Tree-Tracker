# Verification and database upgrades · 验收与数据库升级

[English](../README.md) · [中文](../README.zh-CN.md) · [CI](../.github/workflows/ci.yml)

## Repeatable checks

Use Node.js 24, npm, Chromium or Chrome and PostgreSQL 15. `npm run setup` installs all three lockfiles and generates Prisma Client. Run these commands from the project root.

| Command | Expected result |
| --- | --- |
| `npm run lint` | Both packages pass without modifying files |
| `npm test` | Server unit coverage gates and client tests pass |
| `npm run build` | `client/dist` and `server/dist/src/main.js` are created |
| `npm run test:e2e` | HTTP tests, grading, historical migration fixture, permissions and data preservation pass |
| `npm run test:browser` | A production client, local API and separate browser contexts complete real workflows |
| `npm run test:collab` | Notification persistence across restarts, latency, conflict and reconnection checks pass |

The last three commands **create data**. Use a new, disposable local database with a dedicated URL. The browser tests require an explicit local `TEST_DATABASE_URL`. The API suite accepts that value or a test URL in `server/.env.test`. Keep test data separate from development and production. No test needs an AI key.

后三组测试会写入模拟数据。请先创建空白测试库，在专用终端中将 `DATABASE_URL` 和 `TEST_DATABASE_URL` 指向同一个测试库。迁移后运行两次初始化，再依次运行测试。浏览器测试启动临时端口，结束后自动关闭服务和浏览器。协作测试会重新构建后端，请串行执行。

### PowerShell example

This example assumes an empty database named `skill_tree_test` already exists on your local development PostgreSQL instance. Adjust the connection string if necessary.

```powershell
$env:DATABASE_URL = 'postgresql://admin:password123@127.0.0.1:5432/skill_tree_test?schema=public'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
npm run db:migrate
npm run db:seed
npm run db:seed
npm run lint
npm test
npm run build
npm run test:e2e
npm run test:browser
npm run test:collab
```

Use your installed Chrome by default. For a Playwright-managed Chromium, install the matching browser with `npx --no-install playwright-core install chromium` and set `BROWSER_CHANNEL=chromium`. Set `BROWSER_SCREENSHOTS` to an absolute folder to capture local test frames. The suite launches its own processes, uses temporary ports, and disables external model keys. Run CI jobs sequentially when sharing one build directory.

### Manual smoke test

1. Sign into two different student accounts in isolated profiles. Verify an unpublished course is absent. Publish it from the teacher account.
2. Connect two prerequisites to a third node. Complete only one prerequisite and confirm the third is still locked. Complete both, refresh, then sign in again. The other student must not inherit progress.
3. Approve one item of a replacement draft. The existing quiz must stay live. Finish review and check the selected retake policy. Look up the earlier attempts in question history.
4. Save a version, replace the tree, then restore the saved version. Compare node IDs and attempt counts. Delete a link and reopen the tree.
5. Disconnect while moving a node. Verify the user can see the error. Reconnect and retry. A student's layout change must never affect another viewer.

## Upgrading an existing database

1. Back up the database and retain the matching application revision. Restore the backup into an isolated database first. Record course visibility, existing users, nodes, questions and attempt counts. Stop old clients and writers before switching versions.
2. Run `npm run setup`, set the isolated database URL and run `npm run db:migrate`. Skip demo seeding on real data. From `server/` run `npx --no-install prisma migrate status` and `npx --no-install prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. The diff should be empty.
3. Compare the counts. Review any legacy drafts that were visible to students. The v1.1 migration retains public courses with recorded activity as published and hides inactive drafts. A previously public draft with only preview activity may need reclassification. Verify visibility before resuming service.
4. A shared `metadata.status` cannot identify an individual learner. Only a real student with correct attempts on every approved question in that edition gets a migrated completion. Pending questions remain drafts. Keep unsupported historical claims for manual review. Never award them to every learner.
5. Validate two learners, one instructor and historical quiz records. To undo an application/database rollout, switch back to the matching application and restore the pre-upgrade backup into a separate database. A graph snapshot only reverts course content. It cannot undo a database migration. Preserve any new attempts separately before reverting.

### 升级前检查

先将数据库备份还原到独立实例，核对课程可见性、用户、题目和作答数。停止旧客户端写入后迁移。真实数据无需运行示例初始化。确认迁移状态和结构一致后再切换。

旧版共享的掌握状态无法证明具体是谁完成的。只有能关联到学生本人、且该版本所有已发布题目都曾答对的记录才会转成个人完成记录。旧草稿中有作答的公开课程会保留可见性，只有试答的课程也应由教师复核。结构快照只能恢复课程内容，数据库回退需要匹配的旧版程序和备份。回退前应另存新增的作答数据。
