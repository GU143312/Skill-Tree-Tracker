# Skill Tree Tracker · Architecture and API

[Quick start](../README.md) · [中文指南](../README.zh-CN.md) · [Test guide](verification.md) · [HTTP examples](../server/api-test.http)

## Course design

The [course catalog](../server/src/design/kits.ts) reads the two local manifests and validates their lessons at startup. Keep [content/courses](../content/courses/) alongside the server. Students request resources through an authorized lesson and a fixed filename registry. Answer indexes, teaching memos and unreleased content stay outside student graph responses. The public source tree contains the teaching materials, so these practice questions are unsuitable for a confidential exam.

| Step | What is persisted |
| --- | --- |
| Import or copy | One import per instructor and kit key. Reopening preserves edits. A copy starts with the source's live lessons, selected questions and dependencies. It omits the teacher memo, draft, roster, class dates, learner data and history. |
| Save | [CourseDesign](../server/prisma/schema.prisma) holds the author's document, draft ID, revision and base content revision. After about two seconds of inactivity the studio attempts to save. A per-tab recovery copy protects unsaved input. Settings use a separate course timestamp. |
| Review | [Validation](../server/src/design/document.ts) checks keys, prerequisites, teaching order, cycles, scheduling, question review and mastery policy. A warning can be acknowledged. Student preview uses local state. |
| Publish | [Design service](../server/src/design/design.service.ts) locks the official tree, checks course ownership, draft stamp, live content and impact again. [Release](../server/src/design/live.ts) checkpoints the previous content, keeps IDs by lesson key, archives retired lessons, installs approved editions, saves the new checkpoint and clears the draft in one transaction. Only a successful commit sends a revision notification to open viewers. |
| Recover | A preview compares current content and the checkpoint. Restore preserves later answers and private learner material. Students can read their own retired notes and reselect a goal. |

The dashboard creates courses with `studio: true`. In a staged official course, content and quizzes pass through design review. Coordinate changes remain separate. The v1.2 API can still create a classic course. Existing live courses with a pending quiz review or oversized content retain classic tools during migration. Saving a compatible design adopts the staged workflow. Legacy subtitles such as `Week 2` or `第 2 周` are suggestions until confirmed. Studio limits are 150 lessons, 100 prerequisites per lesson and 40 questions per lesson. HTTP JSON requests have a 3 MB limit.

## From a click to a grade

1. [App](../client/src/App.tsx) restores a saved session or shows the login screen. The dashboard loads the appropriate role view. Opening a course loads the graph workspace on demand.
2. [Graph state](../server/src/tree/graph-state.ts) checks the requesting account and derives each lesson's status from active edges, any teacher pause and this student's completion records. The map and the keyboard list use the same result.
3. [Assessment](../server/src/assessment/assessment.service.ts) checks the live edition and prerequisites under the tree lock. A graded attempt is tied to the student's ID, the lesson and the exact question. Passing all published questions completes that edition. A lesson without published questions can be completed directly.
4. [Recommendations](../server/src/learning/recommendation.ts) walk an unfinished goal's prerequisite chain, stopping at mastered lessons. Recent activity breaks ties among available lessons. If the goal has no available step, another available lesson can be suggested. The next step is empty if nothing is available.
5. [Teaching](../server/src/teaching/teaching.service.ts) reads official attempts and completion records in a consistent database transaction. [Metrics](../server/src/teaching/metrics.ts) group them by student, lesson and question. The browser exports the filtered report with [CSV helpers](../client/src/features/teaching/csv.ts).

## Ownership and visibility

| Data | Scope | Source |
| --- | --- | --- |
| Official tree | Owner teacher. Students can read a published, public tree when its audience is open or they are enrolled. Delegated layout and graph edits require a separate grant. | `Course`, `Tree`, `Node`, `Edge`, `CourseStudentPermission` |
| Class | A course may have several classes. Each enrolled learner may belong to one class within the course. The target date is advisory. Removing a class unassigns its members. | `CourseGroup` |
| Personal plan | One editable private copy per student and course. The copy starts with the lesson structure and links. Official questions, attempts and grades stay on the original. Later edits are independent. | `Tree.parentTreeId`, `Node.metadata.sourceNodeId` |
| Quiz | A teacher reviews the replacement in a separate edition. The old set remains active until the new set is fully approved. Published questions and attempts remain addressable by ID. | `Node.quizVersion`, `Node.pendingVersion`, `AssessmentQuestion`, `AssessmentAttempt` |
| Progress | A student's completion is unique per lesson and edition. Carry-over creates completion evidence for the new edition without inventing new attempts. | `LearningCompletion` |
| Study tools | Private to the learner. Visits update recency. Notes and self-checks have different revision checks. A change to the underlying task, checks or rubric prompts a new self-check. Each tree has at most one active goal per learner. | `LessonStudy`, `LessonDay`, `StudyGoal` |

The [schema](../server/prisma/schema.prisma) and [migrations](../server/prisma/migrations/) define the persisted data. The shared graph never supplies a learner's grade. A new prerequisite affects unfinished lessons immediately. Existing completion records remain in place.

## Editing and recovery

- On a destructive preview the server returns a graph revision and an `impactToken` scoped to the affected tree or lesson. Grade and private study changes invalidate the confirmation under the same tree lock. Ordinary reads and visits leave it valid. A stale operation returns 409. Only a general warning about private material is shown to the instructor.
- [Choice validation](../server/src/assessment/quiz-integrity.ts) compares trimmed, NFC-normalized options while retaining case and internal spacing. A repeated batch request must carry the same payload. An ambiguous old question keeps its original evidence but needs review before more answers. A quiz switch on a published course captures the previous content unless a matching snapshot already exists.
- [The PostgreSQL adapter](../server/src/pg-adapter.ts) queues statements that Prisma dispatches on one transaction connection. Parallel requests on other connections proceed independently.

- PostgreSQL stores committed graph data. Tree edits, approval and grading take a transaction-scoped lock for that tree, then recheck live state. Node content and position have separate revision counters. A conflict returns HTTP 409. [Movement history](../client/src/features/graph/useMovement.ts) applies coordinate changes only. For a read-only viewer the move stays local.
- [Hocuspocus](../server/src/collab/hocuspocus.service.ts) runs on the HTTP server's WebSocket endpoint. The authenticated `updates:<treeId>` document carries change notifications and presence. [useGraph](../client/src/features/graph/useGraph.ts) fetches a fresh graph after incoming changes, reconnection and focus. While visible it checks the graph revision and access mode every ten seconds. Old shared snapshots are never merged back into the course.
- [Outline review](../server/src/tree/outline.ts) checks draft ownership and lesson IDs. [Layout](../server/src/tree/layout.ts) validates dependencies, schedules by the longest prerequisite chain and places appended nodes outside the old layout. Import recomputes the proposed structure. Duplicate titles are warnings and never identify an existing lesson.
- [Checkpoints](../server/src/tree/snapshots.ts) retain lesson identity and quiz references. Replacing or retiring lessons keeps the associated history. A restore changes the active structure and edition references. Newer submitted answers stay in history.
- Archiving removes the official course from student discovery. Personal copies remain available to their owners. Hard deletion is rejected when attempts, completions, saved study content, goals or revised personal plans would be lost.

## Main API paths

The examples in [server/api-test.http](../server/api-test.http) use port 3001. Send the access token from `POST /auth/login` as `Authorization: Bearer <token>` on application requests. See the [server](../server/README.md) and [client](../client/README.md) directory guides.

| Task | Endpoint |
| --- | --- |
| Check database and collaboration | `GET /health` and `GET /collab` |
| Browse, create or change courses | `GET /courses`, `POST /courses`, `PATCH /courses/:id`, `PATCH /courses/:id/status` |
| Inspect kits, import and copy | `GET /course-kits`, `GET /course-kits/:key`, `POST /course-kits/:key/import`, `POST /courses/:id/copy` |
| Design | `GET` or `PATCH /courses/:id/design`, `POST /courses/:id/design/discard`, `POST /courses/:id/design/publish`. Send `draftId`, `expectedRevision` and `baseRevision` from the latest state. Include the reviewed `impactToken` on publication. |
| Check affected learning evidence | `GET /trees/:id/impact` with optional `nodeId`, `GET /trees/:id/versions/:snapshotId/preview` |
| Create or retrieve a private plan | `POST /courses/:id/fork`, `GET /courses/:id/my-branch` |
| Read or refresh the graph | `GET /trees/:id`, `GET /trees/:id/version` |
| Preview, apply and restore | `POST /trees/:id/drafts/preview`, `POST /trees/:id/drafts/import`, `GET /trees/:id/versions`, `POST /trees/:id/versions/:snapshotId/restore` |
| Study | `GET /learning/overview`, `POST /learning/nodes/:id/visit`, `PATCH /learning/nodes/:id`, `PATCH /learning/trees/:id/goal` |
| Calendar and retired lessons | `GET /learning/trees/:treeId/activity?days=7` or `days=28`, `GET /learning/retired` |
| Lesson files and private checklists | `GET /learning/nodes/:id/resources/:file`, `GET` or `PATCH /learning/nodes/:id/check` |
| Answer, practise or self-complete | `POST /nodes/:id/assessments/answer`, `POST /nodes/:id/assessments/practice`, `POST /trees/:id/nodes/:nodeId/complete` |
| Edit pending quizzes | `POST /nodes/:id/assessments/manual/batch`, `PATCH /nodes/:id/assessments/:questionId`, `POST /nodes/:id/assessments/:questionId/approve` |
| Manage classes and access | `POST /courses/:id/groups`, `GET /courses/:id/students`, `POST /courses/:id/students`, `PATCH /courses/:id/students/:studentId/group`, `PATCH /courses/:id/students/:studentId/official-edit` |
| Filter a report | `GET /courses/:id/analytics` with optional `groupId`, `snapshotId` and `week`. Use `groupId=ungrouped` or `week=unscheduled` where applicable. A standalone historical edition uses the ID returned in `standalone`. |

### Report definitions

- [Daily activity](../server/src/learning/activity.ts) uses UTC instants and calendar days in the course time zone, initially `Asia/Shanghai`. The chart covers 7 or 28 dates including the unfinished current day. The first tracking day is partial and earlier attendance is unknown. A real visit, graded submission or self-completion is evidence. A teacher's carry-over creates no activity. First tries are ranked across history before the date window is applied.
- Visit storage records only first and last instants per learner, lesson and local date. On a zone change those instants are regrouped. This cannot reconstruct intermediate visits. Official and private timelines are separate. Teachers see graded evidence and completion sources, never private reading history.
- The cohort is established for the edition before filtering a week. `completed` describes the selected lessons and `courseCompleted` describes the complete edition. A matrix cell distinguishes no evidence from attempted but zero mastered. First-choice counts retain ties and display sample size. Unresolved means a formally missed question with neither a pass on that question nor mastery of that edition. Lesson counts deduplicate learners.

- The cohort includes enrolled students, including those with no activity, plus students with official evidence for the selected edition. Class filters use **current** membership. A former member with evidence appears under ungrouped.
- An edition selects lesson IDs and quiz versions. Matching attempts made after the checkpoint count as well. Use the CSV export to retain a point-in-time copy.
- Started means at least one graded attempt or completion. Finished means all lessons mastered in a nonempty edition. Lesson mastery uses the full selected cohort as denominator.
- First-try accuracy counts the earliest attempt per student and question, ordered by creation time and then ID. Common mistakes count those first wrong choices. A correct retry adds one attempt and can clear an unresolved question. Practice, teacher previews and personal copies add no official attempts.
- The three exports use the same class, edition and week as the report. The grade file covers every selected student, independent of the visible page and local search. CSV files use UTF-8 with a BOM and quoted fields. Private notes and bookmarks never appear.

## 中文开发速查

内置教材在 [content/courses](../content/courses/)，由[课程包目录](../server/src/design/kits.ts)核对清单、题目与素材白名单。公开源码含题库与答案，适合教学练习。学生在应用内只能读取已授权的课节和允许的反馈。新增课程包需要同时登记课程键和素材文件，不能让客户端指定磁盘路径。

[课程设计](../client/src/features/design/)把课节稳定键与显示顺序、坐标分开。设计草稿单独存储，约两秒无输入后自动保存。服务端持有树锁时复核草稿版本、正式内容版本和影响范围。发布前后保存快照，事务提交后才通知学生页重新读取。遇到 409 要重新比较，不能用旧摘要直接重试。已纳入课程设计的官方树允许单独保存布局，教学内容经过草稿发布。

访问记录按学生、课节和课程本地日保存首次及末次访问。默认时区为 `Asia/Shanghai`。跟踪启用当天为部分覆盖，更早日期无法还原完整到访记录。沿用掌握保留原学习依据，历史来源时间缺失时显示未知。个人路径独立统计，教师看不到私人阅读轨迹或自评分数。周次筛选保留整版统计人数，区分所选范围完成和全课完成。没有结构快照的旧题组可单独查阅，不能据此恢复整课。

学生首页从 [learning](../server/src/learning/) 读取目标、最近学习、错题和收藏。技能树的画布与列表共用 [graph-state.ts](../server/src/tree/graph-state.ts) 的结果。掌握记录按学生、节点和题组版本区分。已掌握节点会保留成绩，未完成节点按照当前全部先修关系和教师暂停状态判断是否开放。

教师可在 [courses](../server/src/courses/) 管理名单、分班和结构编辑权限。只允许课程拥有者审核题目和读取 [teaching](../server/src/teaching/) 报表。更换题组时可选择保留掌握记录或要求重答。旧作答仍与原题关联，沿用成绩不会虚构一次新作答。个人路径独立编辑，课程归档后仍由本人访问。

**报表按所选版本的节点和题组统计，班级按当前名单筛选。** 同一题组在保存版本之后产生的作答也会纳入。未分班包含保留该版正式学习记录的离班学生。开始人数按有作答或完成记录的人数计算。首次答对率只看每位学生对每一道题的第一次正式提交。自由练习、教师预览和个人路径不计入。导出覆盖当前班级和版本的所有学生，不受搜索框和分页影响。

遇到保存失败时先保留草稿，检查 `/health` 和 `/collab`，再刷新或重试。版本冲突需要核对最新内容。数据库升级与回退见[验收指南](verification.md#upgrading-an-existing-database)。
