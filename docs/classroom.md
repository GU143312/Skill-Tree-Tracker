# From a question to a revised lesson · 从一道错题到一次改课

[English quick start](../README.md) · [中文快速上手](../README.zh-CN.md) · [中文课堂操作](#中文课堂操作) · [Report definitions](architecture.md#report-definitions)

## Try a class in ten minutes

Use a teacher and a student in separate browser profiles. For a class with results, start with the six-lesson **Data analysis with Python** sample. For the full project, import the 12-lesson kit. These are independent courses with different learners and questions.

1. In **Manage → Lessons & questions**, look at *Group & aggregate*. Only 2 of 6 first attempts were correct. Four students picked a wrong answer on their first try, two still need a correction and 4 of 8 have mastered the lesson. The chart lesson also has 33% correct first tries, but only three responses. Start with the larger group.
2. Select the question. Check the four choices and the misconception behind a distractor. With the current edition selected, start a lesson or question revision. A historical edition is read-only. Editing feedback, difficulty, teaching target or question order keeps partial passes and first tries. Changing prompts, choices, answers or question membership creates a new scoring version. Choose how to handle completed lessons. Everyone still in progress starts the new assessment from the beginning.
3. Save the draft and preview an incorrect answer on a phone-sized screen. Check the hint, retry and read the explanation. Preview creates no student visits, grades or enrollments. Return to the same lesson to edit it.
4. In **Review & publish**, resolve required changes and inspect the difference from the published course. Confirm warnings only after reading them. A conflicting save or intervening graded answer requires another review. Check the old edition in **Manage** after publication.
5. Select **First misses**, **Corrected** and **Awaiting correction** to compare learners. The aggregation example starts at **4 / 2 / 2**. As the demo student, answer the outstanding aggregation question correctly and practise once. After refresh it should read **4 / 3 / 1**. Course attempts increase from 37 to 38, first correct stays 22/31 and unresolved questions fall from 3 to 2. Small samples do not establish the effect of a lesson change.
6. Select class, week and edition before saving the three CSVs or **Archive report · HTML**. A historical quiz uses today's roster and includes later answers to those same questions. Use the saved HTML file for the membership and results at report time. Keep it private. A course learner code distinguishes identical names.

![Compare mastery counts against each class size](images/v1.3/en-matrix.png)

## Teach the four-week project

The kit **Python 数据分析实战 · 从订单到销售报告** is written in Chinese. Start with the [setup guide and warm-up](../content/courses/python-orders/guide.md). The [raw orders](../content/courses/python-orders/orders.csv) are synthetic. No external data source or API is used.

| Week | Lessons | Evidence to ask for |
| --- | --- | --- |
| 1 · 90 min | 01–03 · Scope, import, inspect | Identify the five fields. Distinguish a missing value, a duplicate and a real zero. |
| 2 · 90 min | 04–06 · Deduplicate, handle missing values, filter | Reconcile 18 rows to 17 orders and 13 valid paid orders. Five exceed ¥100. |
| 3 · 90 min | 07–09 · Region, week, reconciliation | Explain ¥1,080, ¥1,150 and ¥1,280 from individual transactions. Compare two complete weeks. |
| 4 · 90 min | 10–12 · Chart, interpret, reproduce | Deliver a labelled chart, a numeric table, cleaning decisions, a one-page brief and a runnable local script. |

**Lesson 07 in 30 minutes.** Spend five minutes predicting the discrepancy, twelve comparing region groups with and without a missing key, eight reconciling the detail and five recording the cause. Use the [reference rows](../content/courses/python-orders/valid-orders.csv) to rehearse this lesson in isolation. For the final script, start from the raw orders. Keep the input CSV unchanged.

**Assessment.** Passing both questions marks a lesson as mastered. Self-checks are private. The project rubric allocates 30 points to cleaning, 30 to reconciliation, 20 to chart quality and 20 to interpretation and reproducibility. Aim for 80. When figures disagree, return to lesson 09 before scoring. Ask a classmate to reproduce the result from [the report template](../content/courses/python-orders/report.md). Review the files in person.

## Optional sales brief

For a quick demonstration on a **new local demo database**, run `npm run db:seed` followed by `npm run db:projects`. The teacher sees **Order brief · project demo**, two learners named Alex, three submissions, one pending and one returned. The two learners have distinct course codes. The demo student can revise the returned version. The other learner has already submitted a revision. If the same demo teacher already imported the Python kit, the command skips it to protect existing work. Use a different instructor account or a separate demo database for a fresh kit.

1. **Instructor** · In an imported Python orders course, open lesson 12 and select **Enable final brief submissions**. Check student preview and the 100-point rubric. Publish, then enroll the learner. Copies and SQL lessons have no submission entry.
2. **Student** · Meet prerequisites in the official course. Open **My project**, enter the counting rule, valid row count, regional amounts, exception handling and conclusion. Explicitly save a private draft. Preview the version and confirm submission. Keep the receipt. The instructor only sees submitted versions.
3. **Instructor** · In **Manage → Final projects**, select the class, status and task. Look up a learner by name or course code. A first draft with three regions totals ¥1,080. Score each criterion and return it with a specific suggestion to check the missing region.
4. **Student** · Refresh feedback. Include O009 as `Unknown` for ¥70. Reconcile 13 valid paid orders and ¥1,150. Save the changes and confirm version 2. Editing during review does not change version 1.
5. **Instructor** · Compare both versions. Verify the plot and reproducible script in class, record the scores and confirm approval. The learner can refresh to read the feedback. This assessment contributes no quiz attempts. Turning the switch off and republishing preserves history for authorized users.

![The instructor compares the submitted brief with the previous version](images/v1.4/en-project-compare.png)

## 中文课堂操作

**先选对课程。** 六节课的《Python 数据分析》是带有模拟成绩的演示班。十二节课的《Python 数据分析实战 · 从订单到销售报告》是教师自行导入的四周课程包。两门课分别记录进度。用两个浏览器配置登录教师和学生账号，方便对照。

### 从模拟班找到补讲重点

1. 教师打开 **教学管理 → 节点与错题**。在“分组统计”中，6 人作答，首答正确 2 人，4 人首次选错，2 人仍未通过，掌握人数为全班 8 人中的 4 人。“图表设计”同样只有三分之一首答正确，却只有 3 人作答。先核对样本量和未通过人数，再安排补讲。
2. 选中错题看四项分布和误区。回到当前版本可起草讲解或题目修订。旧版仅供查阅。只改讲解、反馈、难度、考查目标或题序会保留半途作答。改题干、选项、正确答案或增删题目时，检查题号和影响人数，选择沿用整节掌握或重新学习。未完成的学生从新题组开始。
3. 逐一打开首次答错、已订正和待订正名单，初始为 **4 / 2 / 2**。学生在错题本订正“分组统计”后再次练习，三项变为 **4 / 3 / 1**。教师刷新报表，正式提交应从 37 增至 38，总首答仍为 22/31，全课待纠正题数从 3 降至 2。
4. 切换班级、周次与版本。数字旁的分母是统计范围，空白记录用横线表示。查看矩阵格中的已掌握、已尝试未掌握和未尝试名单。可切换表格或导出 CSV。搜索与分页只影响屏幕上显示的名单。
5. 在“班级与名单”中可以为同名学生设置课程内姓名，用课程代号区分。查看历史题组时仍按当前班级统计。调班之前用 **结课留档 · HTML** 保存所选范围。调班、订正或发布后，原文件保持生成时的结果。成绩、掌握矩阵和选项分布三份 CSV 都注明筛选条件与生成时间。

![按首次答错、已订正和待订正核对名单](images/v1.4/zh-correction-detail.png)

### 从课程包开一门新课

1. 教师打开 **课程包**，导入 Python 实战课。导入只产生本人草稿。课节按周编排，超出预算会提醒。用上下移动、批量调周或键盘调整顺序。修改先修后先预览修正，可撤销。
2. 试改第 07 节讲解。停止输入约两秒会自动保存，离开前确认“草稿已保存”。学生预览可模拟零进度、先修已完成或一次错误，可切换语言和手机宽度。预览不会生成名单、访问或成绩。
3. **检查并发布** 会列出阻止发布的错误、提示、换题策略和影响范围。若其他窗口已保存，先看字段差异。若审核期间有人交卷，重新核对影响范围再确认。成功发布后，已连接的学生页会更新。
4. 学生从第 01 节下载[课前指南](../content/courses/python-orders/guide.md)和[原始文件](../content/courses/python-orders/orders.csv)。先完成三道不计分自检。周进度中点开锁定课节可查看尚缺的先修，点开可学课节可直接学习。按天查看近 7 或 28 天的作答，标有缺口的日期无法判断是否访问过。
5. 每周 90 分钟。第 1 周明确问题、读表、区分缺失、重复与零值。第 2 周去重、处理缺失并筛选有效订单。第 3 周核对地区和周汇总。第 4 周制作图表、撰写[一页简报](../content/courses/python-orders/report.md)，从原始数据独立重跑。
6. 最后一节按清洗 30、对账 30、图表 20、结论与复现 20 自评，建议达到 80 分。总额不符先返回第 09 节。作品可以选择只在课堂复核，也可以按下方步骤开启简报提交。代码、原始文件和图表留在本机。

![课节编排、先修与教学内容](images/v1.3/zh-design.png)

### 第 12 节可选作品提交

只想演示批阅时，在新的本地演示库运行 `npm run db:seed` 和 `npm run db:projects -- --zh`。进入“订单简报 · 作品试教”，两名同班“小林”一共交了三版，最新状态分别为待复核和待修改。待修改的第一版属于演示学生，另一名学生已经重交。已有演示课或同一演示教师已导入 Python 课程包时会跳过，避免覆盖。正式试教请使用自己的教师账号和课程。

1. 教师在原订单课程包的第 12 节勾选 **启用结课简报提交**，检查预览和总分 100 分的量表，再发布课程、添加学生。复制课节或复制课程不会复制提交入口。
2. 学生满足先修条件后，在官方树打开 **我的作品**，填写统计口径、有效行数、地区明细、异常处理和结论。先保存私人草稿，再预览并确认提交。教师只看到正式版本。
3. 教师进入 **教学管理 → 结课作品**，按班级、状态、任务筛选，用姓名或代号查找。若三区只有 1,080 元，逐项给分，写清“请核对 O009 的缺失地区如何处理”再退回。退回必须写明修改建议。
4. 学生刷新反馈，把 70 元归到 `Unknown`，核对 13 笔有效订单共 1,150 元，修改结论后再交第 2 版。复核期间可以改私人草稿，已交版本保留。
5. 教师对照两版，在课堂核验图表和脚本，逐项打分后确认通过。学生刷新反馈查看分数。停用入口并发布后，有访问权的用户仍可查阅已交作品。改动任务、检查项或量表会分开保存，恢复相同任务才接回原记录。

![教师对比简报的两个版本](images/v1.4/zh-project-compare.png)

### 第 07 节的 30 分钟

先用 5 分钟预测漏计原因，12 分钟对比分组，8 分钟核对明细与小计，再用 5 分钟写出漏掉的订单号和修复理由。单节复习可用[参考明细](../content/courses/python-orders/valid-orders.csv)。正式交付的脚本应只依赖原始订单。

<details>
<summary>教师核对表 · Instructor checks</summary>

| Check / 核对项 | Expected / 预期 |
| --- | --- |
| Rows / 记录 | 18 → 17 unique / 去重 → 13 valid / 有效，其中 5 笔严格大于 100 元 |
| Region / 地区 | East 490 + South 300 + West 290 + Unknown 70 = ¥1,150 |
| Missing region / 地区缺失 | Excluding O009 loses ¥70 and yields ¥1,080. O009 已支付，缺失的是地区。 |
| Duplicate / 重复计入 | Counting O008 twice yields ¥1,280. O006 的零金额仍有效。 |
| Week / 周 | 2026-03-02–08 ¥660 → 03-09–15 ¥490. Change / 变化 −¥170，−25.8%。两周不足以推断长期趋势。 |
| SQL lab / 借阅联结 | Two books, two readers and three loans. 三表联结得到 3 行，按书名去重剩 2 行。 |

</details>

## Recovery · 恢复

- **Draft / 草稿** — Reconnect to the local service before retrying. If another window saved first, compare changes before replacing its work. 本地恢复内容按账号、课程和标签页隔离，另一个窗口不会替你保存尚未上传的输入。
- **Size / 大小** — At 80% of the 3 MiB request limit the studio warns. Over the limit, export the private JSON backup and shorten the draft. 备份含答案和教师备忘，可手工复制内容。超限时不会自动保存。
- **Study / 学习** — Copy any unsaved study notes or checks before leaving the workspace. 改课期间本页保留未保存笔记和自检。切换任务后可对照原稿，关闭页面或确认放弃后无法找回未保存内容。
- **Publication / 发布** — Use the version history to preview a restore. Check lesson IDs, affected quiz editions and any new answers. 恢复只切换结构、教材和题组引用，较新的作答仍保留。退役课节的私人资料由原学生从复习入口取回。
- **Archive / 归档** — Archive a course with private project work or submitted versions. 仅有作品草稿、尚无测验作答时也不能直接删除课程。课程归档会暂停学生访问，教师仍可查看已交版本。
- **Database / 数据库** — Follow the [upgrade and recovery guide](verification.md#upgrading-an-existing-database). 误发教材可用课程快照，数据库回退需要独立备份和新增记录核对。
