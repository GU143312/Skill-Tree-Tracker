# Verification and database upgrades · 验收与数据库升级

[English](../README.md) · [中文](../README.zh-CN.md) · [Classroom guide](classroom.md) · [v1.4 results](releases/v1.4.md) · [CI](../.github/workflows/ci.yml)

## Repeatable checks

Use Node.js 24, npm, Chromium or Chrome and PostgreSQL 15. `npm run setup` installs all three lockfiles and generates Prisma Client. Run these commands from the project root.

| Command | Expected result |
| --- | --- |
| `npm run lint` | Both packages pass without modifying files |
| `npm test` | Server unit coverage gates and client tests pass |
| `npm run build` | `client/dist` and `server/dist/src/main.js` are created |
| `npm run test:e2e` | HTTP tests, grading, historical migration fixture, permissions and data preservation pass |
| `npm run test:classroom` | Two isolated schemas reproduce classroom figures, the complete 12-lesson journey and the optional sales brief demo. Re-running the demo leaves existing work unchanged |
| `npm run test:browser` | A production client, local API and separate browser contexts complete real workflows |
| `npm run test:collab` | Notification persistence across restarts, latency, conflict and reconnection checks pass |
| `npm run benchmark:learning` | A private temporary schema models 10 and 100 courses. Query counts must remain bounded |
| `npm run benchmark:teaching` | Checks 10 and 100 learners, a week, a snapshot, three scoring editions and two project versions per learner. Requires bounded queries and warm P95 below one second |
| `python tests/content/verify_materials.py` | Optional independent check of trusted teaching examples with Python, pandas, Matplotlib and SQLite. Runs the full project with and without the reference CSV |

**Use a disposable local database for all mutating checks.** This includes migrations, seeding, HTTP, browser, collaboration and benchmark tests. Set `DATABASE_URL` and `TEST_DATABASE_URL` to the same dedicated database in a fresh terminal. The HTTP suite can also read `server/.env.test`. Keep that file out of version control. No check needs an external model key.

使用单独的空白测试库。迁移、初始化、端到端测试、协作测试和性能测试都会写入数据。下列命令按顺序执行，浏览器和协作测试会启动独立进程。请先完成构建，再运行浏览器和性能测试。协作测试会重建后端，不要在同一目录同时运行其他测试。

### PowerShell example

This example assumes a local PostgreSQL database named `skill_tree_test` already exists. Adjust the example credentials to match the disposable instance.

```powershell
$env:DATABASE_URL = 'postgresql://admin:password123@127.0.0.1:5432/skill_tree_test?schema=public'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
npm run setup
npm run db:migrate
Push-Location server
npx --no-install prisma migrate status
npx --no-install prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
Pop-Location
npm run db:seed
npm run db:seed
npm run db:classroom -- --zh
npm run db:classroom -- --zh
npm run db:projects -- --zh
npm run db:projects -- --zh
npm run lint
npm test
npm run test:e2e
npm run build
npm run test:classroom
npm run test:browser
npm run test:collab
npm run benchmark:learning
npm run benchmark:teaching
python tests/content/verify_materials.py
```

The Python material check uses locally installed packages and runs separately from the npm checks. The [browser runner](../tests/browser/run.cjs) uses temporary ports, builds a production client, disables model keys and blocks page requests outside the local app and its API. Chrome is the default. To use a previously installed Playwright Chromium set `BROWSER_CHANNEL=chromium`. If required, provision it before offline use with `npx --no-install playwright-core install chromium`. Set `BROWSER_SCREENSHOTS` to an absolute folder for screenshots. The collaboration runner starts near port 3301. Set `SUITE_HTTP_PORT` to change the starting port.

| `BROWSER_FLOW` | Focus / 重点 |
| --- | --- |
| `graph` | Editors, notifications, conflicts and keyboard interaction · 图谱协作与冲突 |
| `publishing` | Classic import, layout, review and recovery · 兼容旧版的发布与恢复 |
| `learning` | Goals, notes, review and class reports · 个人学习与教学管理 |
| `reliability` | Course settings, tab switches, reload and competing saves · 设置草稿恢复与冲突 |
| `course` | Lesson 07, mobile CSV, retry, feedback, practice and immediate publication · 单节试教和已连接学生页更新 |
| `studio` | Conflicting windows, lost connection, preview, scheduling, copy and release · 多窗口、断连、预览、排课、复制与发布 |
| `charts` | Four views, three CSV exports, keyboard, failed loads and responsive widths · 图表与导出对账 |
| `continuity` | Feedback, same prompts, deleted questions, draft recovery and correction return · 原题定位、原稿和订正返回 |
| `privacy` | Prerequisite and rubric changes, saved scores, private notes and account changes · 先修、量表、自检与换账号 |
| `sync` | Two tabs in one browser profile, reconnection and concurrent grading · 同账号双窗口、重连及并发答题 |
| `delivery` | Lost receipts, deliberate retries, UTF-8 limits, 413 and local backup · 丢失回执与超限草稿 |
| `corrections` | Class transfers, frozen report, same-name learners and correction totals · 调班、定稿、同名与订正 |
| `projects` | Preview, private draft, lost receipt, both versions, instructor review and paused history · 交稿、退回、重交与停用 |

For a single flow in PowerShell use `$env:BROWSER_FLOW='studio'`. Clear it with `$env:BROWSER_FLOW=$null` before a full run. 断网验收前备齐依赖、Prisma 引擎和浏览器。保留本机网络，模型密钥留空。不要把密钥、连接串或真实班级的截图放入仓库。

### Classroom reconciliation

Run `npm run test:classroom` after building. The [script](../server/scripts/verify-classroom.cjs) uses an isolated schema for classroom and course checks, then a separate one for the project demo. It removes both on exit. It also publishes one quiz revision with carry-over and compares the original report again. The full project deliberately includes one wrong answer followed by a correction. Expect 12/12 lessons, 23/24 correct first tries, 25 graded attempts and zero unresolved. These figures are synthetic test inputs.

教材独立复核需在已安装 Python 3、pandas 和 Matplotlib 的环境运行 `python tests/content/verify_materials.py`。先用标准库重算 13 笔有效订单、5 笔超百订单及对应金额，再在临时目录运行随仓库提供的教学代码并核对图表文件，最后在内存 SQLite 中核对三行联结结果。该步骤仅适用于已审核的内置教材，应用不会执行学生提交的代码。

On a new database the English classroom command is `npm run db:classroom`. Use the `-- --zh` form on the first run to create Chinese lesson content. The interface language can be switched independently. Use the sample accounts from the [quick start](../README.md#try-both-roles).

1. On the teacher's Python report, expect 8 students in two classes of 4. Seven have started, two have completed all six lessons and there are 37 graded attempts. The first-try count is 22 correct out of 31, rounded to 71%.
2. Check the aggregation lesson. Six students attempted it and four initially chose the same wrong option. Confirm 4 initially wrong, 2 corrected and 2 awaiting correction. After one successful correction the counts must be 4, 3 and 1. On the student account open that missed question, retry with the correct response and practise once more. A correct retry brings graded attempts to 38. The practice round leaves the count at 38 and first-try accuracy at 22/31.
3. Export an entire class. Search and change pages before exporting again. The same class and edition produce the same rows as long as nobody changes the data. Verify that neither file contains private notes. See [report definitions](architecture.md#report-definitions).
4. In the optional sales brief class compare the two learners by code. One submission should be pending and one returned across three submitted versions. During the separate [browser exercise](../tests/browser/projects.cjs) return the ¥1,080 version and approve the revised ¥1,150 version after classroom verification. The report stays at 24 attempts before and after reviewing the project.

核对中文示例时，教师进入 **Python 数据分析 → 教学管理 → 节点与错题**。初始人数 8，已开始 7，已完成 2，首次答对 22/31。学生在 **错题本** 中订正 **分组统计** 后再自由练习，正式作答应只从 37 增到 38。按班级和课程版本导出 CSV，检查每位学生的完成数、待重练数和首次答对率。

**[v1.4 acceptance record](releases/v1.4.md)** maps the original issues to tests, including edge cases not covered by the demo. 订正按同一评分题首次答错的学生去重。保存静态报告后调班，核对文件仍为 4/0，本地应用的历史版本按现名单为 2/2。两种口径请分开比较。

### Measuring query growth

The [teaching benchmark](../server/scripts/benchmark-teaching.cjs) runs the local HTTP endpoint on 12 lessons and 24 questions. It discards five warm-ups and times 35 requests for each scope. The 100-student week filter selects three lessons. The eight runs include the current and first of three editions. The project inbox selects one latest version per learner and task out of two submissions each. The report must not add queries per learner or lesson. P95 is the 34th observation after sorting 35 samples. The guard is a local regression check. Real classes and concurrent users require separate measurement.

The [benchmark](../server/scripts/benchmark-learning.cjs) uses a random PostgreSQL schema and removes it on exit. Each course has six lessons, five edges, six approved questions, one enrollment and one wrong answer. The baseline recreates the list query pattern of `2e36bd0` against the same data. The other measurements call the current course service and learning overview separately. Each operation gets two warm-ups and seven timed calls. The guard checks SQL count growth. Timings depend on the machine and exclude browser rendering and network round trips to an API server.

### Manual smoke test

1. Sign into two different student accounts in isolated profiles. Verify an unpublished course is absent. Publish it from the teacher account.
2. Connect two prerequisites to a third node. Complete only one prerequisite and confirm the third is still locked. Complete both, refresh, then sign in again. The other student must not inherit progress.
3. Approve one item of a replacement draft. The existing quiz must stay live. Finish review and check the selected retake policy. Look up the earlier attempts in question history.
4. Save a version, replace the tree, then restore the saved version. Compare node IDs and attempt counts. Delete a link and reopen the tree.
5. Disconnect while moving a node. Verify the user can see the error. Reconnect and retry. A student's layout change must never affect another viewer.
6. Enroll a student in a restricted course, assign a class, grant and revoke edit access, then remove enrollment. A fresh graph read must respect the new membership. Removing a class keeps enrollment and grades.
7. Set a goal with two prerequisites. Check the keyboard list, resume link, private note and bookmark in another browser signed into the same account. A different student should see none of those private fields.

## Upgrading an existing database

### v1.3 → v1.4

Work on a separate restored database first. Pause writes for the final backup. Retain the old application, local course materials and an independent database backup together. The four migrations below run through `npm run db:migrate`. A fresh v1.4 database has **15 migrations**. Do not reset a database or run demo commands on existing course data.

| Migration | What to verify |
| --- | --- |
| [Quiz identities and checks](../server/prisma/migrations/20261227110000_quiz_identity_and_checks/migration.sql) | Existing question IDs and foreign keys are unchanged. Each original question gets its own key. Only identifiable saved checks are copied to task history. A missing timestamp stays unknown. |
| [Receipts](../server/prisma/migrations/20261227111000_request_receipts/migration.sql) | Old attempts have no generated request IDs. Repeated mistakes remain distinct. Pending questions remain pending. |
| [Class labels](../server/prisma/migrations/20261227112000_course_roster_name/migration.sql) | Roster aliases are optional. Group assignments and account names are unchanged. No former group is inferred. |
| [Sales briefs](../server/prisma/migrations/20261227113000_project_briefs/migration.sql) | Three empty project tables. Existing courses stay opted out. No grade is manufactured from a private self-check. |

Before and after migration, compare old columns by stable ID, including timestamps, drafts, private paths, retired lessons, version references and first-try counts. Run the status and diff checks above. Repeat after restarting the API. Verify an unkeyed draft with an instructor, then continue a partial quiz with one student and check the completed version with another. A legacy draft with no unique scoring match remains available for manual review. Overwritten self-checks and missing historical class assignments cannot be reconstructed.

For rollback, first disable submissions and pause all writers. Preserve a second copy with the new receipts, drafts, submissions, comments and task-specific self-checks. Restore the **pre-upgrade backup and matching v1.3 application** in isolation. Check both copies separately before switching. v1.3 cannot display v1.4-only project records. Keep the v1.4 backup and program for these records. A graph checkpoint cannot replace a database backup. See [the local rehearsal and its limits](releases/v1.4.md#database-rehearsal).

### General procedure and older releases

1. Back up the database and retain the matching application revision. Restore the backup into an isolated database first. Record course visibility, existing users, nodes, questions and attempt counts. Stop old clients and writers before switching versions.
2. Run `npm run setup`, set the isolated database URL and run `npm run db:migrate`. Skip demo seeding on real data. From `server/` run `npx --no-install prisma migrate status` and `npx --no-install prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. The diff should be empty.
3. Compare the counts. Review any legacy drafts that were visible to students. The v1.1 migration retains public courses with recorded activity as published and hides inactive drafts. A previously public draft with only preview activity may need reclassification. Verify visibility before resuming service.
4. A shared `metadata.status` cannot identify an individual learner. Only a real student with correct attempts on every approved question in that edition gets a migrated completion. Pending questions remain drafts. Keep unsupported historical claims for manual review. Never award them to every learner.
5. The [v1.2 migration](../server/prisma/migrations/20261227020000_study_and_classroom/migration.sql) gives existing courses an open audience and keeps their current publication status. Existing members start ungrouped. Check the roster before changing any course to enrolled-only. The migration leaves old questions, submissions, completions and versions in place.
6. The six v1.3 migrations add evidence fields, design drafts, visit summaries, course time zones, self-checks, syllabus, learning targets and content revisions. Eligible published courses adopt staged editing. Pending or oversized courses keep classic access. Confirm week suggestions before saving. Existing carry-overs without a source time stay unknown. Check that older quizzes lacking a snapshot appear under their own lesson versions.
7. Compare old IDs and values for courses, nodes, dependencies, questions, submissions, completion sources, snapshots, membership, notes, bookmarks, goals and private plans. Check original publication and access rules with two learners and one teacher. Reopen the local service and confirm data persists. Retain `content/courses/` with the matching application build.
8. For a mistaken publication, use a course restore preview. For a database rollback, stop writes, retain an independent backup of the upgraded state and account for every new record. Restore the previous backup and compatible application in isolation. Reconcile the delta by stable identifiers, including dependent question editions and private changes, before switching back. Replay twice in rehearsal and verify totals are unchanged the second time. Never overwrite a live database with the old copy.

### 升级前检查

从 v1.3 升级时先备份应用、教材和数据库，在还原副本运行四项新增迁移，检查 15 项迁移状态和结构差异。不要初始化演示数据。按原 ID 核对作答、完成时间、快照、班级、草稿、退役课节、个人路径和自检，重启后再核对一次。原题 ID、原成绩与首答分母应保持不变。新题目标识不把同题干的旧题合并。被覆盖的历史自检和从未记录的调班历史无法补回。

回退前先关闭提交并停写，单独保全 v1.4 的自检版本、作品草稿、提交、评语和新增作答。原备份配原应用验证，升级后备份配 v1.4 再验一次。旧程序无法显示新作品，不要用旧库覆盖现有数据。

从 v1.2 升级时先在还原副本执行六项新增迁移。检查已有正式课程是否进入设计草稿流程。超出规模上限或还有待审核题组的课程保留原编辑入口。原有“第 2 周”等副标题须经教师确认，历史沿用掌握缺少原始时间时显示未知。分别核对题组、正式提交、掌握来源、历史快照、名单、笔记收藏、目标及个人路径。检查两名学生的权限与教师的旧版报表。重启后重复读取。不要在已有学习库运行示例初始化。

教材误发时先预览恢复差异。数据库回退要停止写入，分别保存升级前后备份，在独立副本上核对新增的题组、作答、完成和私人记录。用原 ID 补回增量，演练重复执行后总数保持一致。未经核对不要覆盖在用数据库。

先将数据库备份还原到独立实例，核对课程可见性、用户、题目和作答数。停止旧客户端写入后迁移。真实数据无需运行示例初始化。确认迁移状态和结构一致后再切换。

从 v1.1 升级到 v1.2 时，已有课程沿用原发布状态，受众默认开放，原有名单成员为未分班。若要改为名单制，先核实名单并补入需要继续上课的学生。

旧版共享的掌握状态无法证明具体是谁完成的。只有能关联到学生本人、且该版本所有已发布题目都曾答对的记录才会转成个人完成记录。旧草稿中有作答的公开课程会保留可见性，只有试答的课程也应由教师复核。结构快照只能恢复课程内容，数据库回退需要匹配的旧版程序和备份。回退前应另存新增的作答数据。
