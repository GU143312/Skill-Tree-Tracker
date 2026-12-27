# Skill Tree Tracker

[English](README.md) · **简体中文** · [v1.3 更新记录](docs/releases/v1.3.md) · [课堂指南](docs/classroom.md) · [验收与升级](docs/verification.md) · [开发指南](docs/architecture.md)

Skill Tree Tracker 是一套在本地运行的课程学习平台。学生沿着技能树查看先修关系，找到下一节能学的课。教师可以从全班最常选错的答案回到原课节，修改教材、预览并发布，原有成绩仍可追溯。

![学生已学完前两周，可以从第 07 节开始核对地区销售额](docs/images/v1.3/zh-progress.png)

[课程设计](docs/images/v1.3/zh-design.png) · [学习复盘](docs/images/v1.3/zh-activity.png) · [班级掌握矩阵](docs/images/v1.3/zh-matrix.png) · [首次错答分布](docs/images/v1.3/zh-misses.png)

## 用一个真实问题开课

**v1.3** 的 Python 项目从一个问题开始，为什么按地区汇总的销售额比明细总额少了 70 元？学生用四周时间清洗 18 行合成订单，核对金额，画出地区销售图，最后交付一页分析报告。[课前指南](content/courses/python-orders/guide.md) 包含三道不计分自检题和中英文术语表。

| 内置课程包 | 学生任务 |
| --- | --- |
| [Python 数据分析实战 · 从订单到销售报告](content/courses/python-orders/) · 每周 90 分钟，共 4 周 | 从 [orders.csv](content/courses/python-orders/orders.csv) 出发，完成 12 节课和 24 道测验，交付[可复核的报告](content/courses/python-orders/report.md)。 |
| [SQL 小实验 · 图书借阅联结](content/courses/library-joins/) · 35 分钟 | 用 [SQLite 样例](content/courses/library-joins/library.sql) 联结三张表，解释为什么两本书能对应三条借阅记录。共 1 节课、2 道题。 |

两套教材均为**简体中文**，学习和教学界面可切换中英文。学生在本机运行代码。测验掌握、项目检查清单和百分制自评分别记录，作品由教师在课堂上复核。

## 本地启动

建议使用 Node.js 24、npm、PostgreSQL 15。Docker Compose 可选。备齐依赖和数据库后，模型密钥留空即可在本地完成核心流程。

1. 在仓库根目录运行 `npm run setup`，按三份锁文件安装依赖并生成 Prisma Client。
2. 首次配置时将 [server/.env.example](server/.env.example) 复制为 `server/.env`，保留已有配置。可用 `docker compose up -d db` 启动示例数据库，或让 `DATABASE_URL` 指向本地 PostgreSQL。
3. **已有学习数据时，请先[备份并演练升级](docs/verification.md#upgrading-an-existing-database)，跳过两条示例初始化命令。** 全新演示库就绪后，在第一个终端执行以下命令。

```sh
npm run db:migrate
npm run db:seed
npm run db:classroom -- --zh
npm run dev:server
```

4. 在另一个终端运行 `npm run dev:client`，打开 [Skill Tree Tracker](http://127.0.0.1:5173)。遇到连接问题时可检查[数据库](http://127.0.0.1:3001/health)和[协作状态](http://127.0.0.1:3001/collab)。

[前端默认配置](client/.env.example)通过本机 3001 端口连接 HTTP 和 WebSocket。开发环境的 `JWT_SECRET` 留空时使用临时密钥。需要在重启后保留登录状态时，请自行设置固定的私有值。

## 体验教师和学生两种角色

建议用两个独立浏览器配置分别登录。可选的 `db:seed` 会添加六节 Web 示例课和以下本地账号。也可以跳过两项示例初始化，自行注册教师和学生账号。

| 角色 | 演示邮箱 | 演示密码 |
| --- | --- | --- |
| 教师 | `teacher@example.com` | `teacher123` |
| 学生 | `student@example.com` | `student123` |

**试教新项目。** 教师在 **课程包** 中找到《Python 数据分析实战 · 从订单到销售报告》，点击 **导入课程包**。在 **学生预览** 中检查零进度、已学完先修和模拟答错三种状态，再选 **检查并发布 → 确认发布**。再次打开同一课程包会保留本地修改。学生点 **查看官方树**，从第 01 节下载资料。到第 3 周时，在第 07 节用订单明细核对各地区的销售额。

**查看已有数据的班级。** 可选的 `db:classroom` 会额外添加六节课的《Python 数据分析》和数据库示例。首次执行决定示例语言，英文示例使用 `npm run db:classroom`。重复执行保留已有内容。在 **Python 数据分析 → 教学管理** 中，模拟班初始有 **2/8 人完课、首答正确 22/31、正式提交 37 次**。演示学生订正“分组统计”后再自由练习，正式提交只增加到 38 次，首答仍为 22/31。

## v1.3 可以做什么

| 学生 | 教师 |
| --- | --- |
| 切换官方课程或个人路径，从周进度直达可学课节，查看还缺哪些先修。 | 从空白课程、课程包或本人已发布的课程副本开始。编排周次和课时、编辑题组、预览并核对差异。 |
| 复盘近 7 或 28 天的学习活动。推荐卡只显示本课待重练题目，顶部错题本汇总全部课程。通过后可自由练习。 | 按班级、版本、周次查看掌握人数和首次选项分布，从错项起草修订。可导出学生成绩、掌握矩阵和选项分布三类 CSV。 |
| 私人保存目标、笔记、收藏和自检，课节退役后仍可取回笔记。 | 处理多窗口草稿冲突，换题时选择保留掌握或要求重学。恢复前可预览差异，历史作答仍与原题关联。 |

## 仓库结构

| 目录 | 内容 |
| --- | --- |
| [client/](client/README.md) | React、Vite 和 React Flow。包含学习、课程设计、技能树与报表界面。 |
| [server/](server/README.md) | NestJS、Prisma、PostgreSQL 和 Hocuspocus。另有[本地接口示例](server/api-test.http)。 |
| [content/courses/](content/courses/) | 原创课程清单、课节、题库、合成数据和本地练习。 |
| [tests/browser/](tests/browser/) · [tests/content/](tests/content/) | 浏览器流程和教材独立核算。 |
| [docs/](docs/) | 课堂指南、接口、升级验收、[版本记录](docs/releases/)和[历史归档](docs/archive/)。 |

在根目录执行 `npm run lint`、`npm test`、`npm run build`。配置独立测试库后，用 `npm run test:classroom` 核对模拟班数据并走完 12 节课。[验收指南](docs/verification.md)还列出了接口、浏览器、协作测试、两项性能基准和[持续集成检查](.github/workflows/ci.yml)。
