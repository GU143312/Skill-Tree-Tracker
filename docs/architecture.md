# Skill Tree Tracker · Architecture and API

[Quick start](../README.md) · [中文指南](../README.zh-CN.md) · [Test guide](verification.md) · [HTTP examples](../server/api-test.http)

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
| Study tools | Private to the learner. Visits update recency. Editing notes and bookmarks checks a separate revision. Each tree has at most one active goal per learner. | `LessonStudy`, `StudyGoal` |

The [schema](../server/prisma/schema.prisma) and [migrations](../server/prisma/migrations/) define the persisted data. The shared graph never supplies a learner's grade. A new prerequisite affects unfinished lessons immediately. Existing completion records remain in place.

## Editing and recovery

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
| Create or retrieve a private plan | `POST /courses/:id/fork`, `GET /courses/:id/my-branch` |
| Read or refresh the graph | `GET /trees/:id`, `GET /trees/:id/version` |
| Preview, apply and restore | `POST /trees/:id/drafts/preview`, `POST /trees/:id/drafts/import`, `GET /trees/:id/versions`, `POST /trees/:id/versions/:snapshotId/restore` |
| Study | `GET /learning/overview`, `POST /learning/nodes/:id/visit`, `PATCH /learning/nodes/:id`, `PATCH /learning/trees/:id/goal` |
| Answer, practise or self-complete | `POST /nodes/:id/assessments/answer`, `POST /nodes/:id/assessments/practice`, `POST /trees/:id/nodes/:nodeId/complete` |
| Edit pending quizzes | `POST /nodes/:id/assessments/manual/batch`, `PATCH /nodes/:id/assessments/:questionId`, `POST /nodes/:id/assessments/:questionId/approve` |
| Manage classes and access | `POST /courses/:id/groups`, `GET /courses/:id/students`, `POST /courses/:id/students`, `PATCH /courses/:id/students/:studentId/group`, `PATCH /courses/:id/students/:studentId/official-edit` |
| Filter a report | `GET /courses/:id/analytics` with optional `groupId` and `snapshotId`. Use `groupId=ungrouped` for students outside a class. |

### Report definitions

- The cohort includes enrolled students, including those with no activity, plus students with official evidence for the selected edition. Class filters use **current** membership. A former member with evidence appears under ungrouped.
- An edition selects lesson IDs and quiz versions. Matching attempts made after the checkpoint count as well. Use the CSV export to retain a point-in-time copy.
- Started means at least one graded attempt or completion. Finished means all lessons mastered in a nonempty edition. Lesson mastery uses the full selected cohort as denominator.
- First-try accuracy counts the earliest attempt per student and question, ordered by creation time and then ID. Common mistakes count those first wrong choices. A correct retry adds one attempt and can clear an unresolved question. Practice, teacher previews and personal copies add no official attempts.
- Export includes every student for the selected class and edition, independent of the visible page and the local name search. The file uses UTF-8 with a BOM and quotes CSV fields. Private notes and bookmarks never appear in the report.

## 中文开发速查

学生首页从 [learning](../server/src/learning/) 读取目标、最近学习、错题和收藏。技能树的画布与列表共用 [graph-state.ts](../server/src/tree/graph-state.ts) 的结果。掌握记录按学生、节点和题组版本区分。已掌握节点会保留成绩，未完成节点按照当前全部先修关系和教师暂停状态判断是否开放。

教师可在 [courses](../server/src/courses/) 管理名单、分班和结构编辑权限。只允许课程拥有者审核题目和读取 [teaching](../server/src/teaching/) 报表。更换题组时可选择保留掌握记录或要求重答。旧作答仍与原题关联，沿用成绩不会虚构一次新作答。个人路径独立编辑，课程归档后仍由本人访问。

**报表按所选版本的节点和题组统计，班级按当前名单筛选。** 同一题组在保存版本之后产生的作答也会纳入。未分班包含保留该版正式学习记录的离班学生。开始人数按有作答或完成记录的人数计算。首次答对率只看每位学生对每一道题的第一次正式提交。自由练习、教师预览和个人路径不计入。导出覆盖当前班级和版本的所有学生，不受搜索框和分页影响。

遇到保存失败时先保留草稿，检查 `/health` 和 `/collab`，再刷新或重试。版本冲突需要核对最新内容。数据库升级与回退见[验收指南](verification.md#upgrading-an-existing-database)。
