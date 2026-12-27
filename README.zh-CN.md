# Skill Tree Tracker

[English](README.md) · **简体中文** · [v1.4 更新记录](docs/releases/v1.4.md) · [课堂指南](docs/classroom.md) · [验收与升级](docs/verification.md) · [开发指南](docs/architecture.md)

Skill Tree Tracker 是一套在本地运行的课程学习平台。学生沿技能树查看先修关系、练习和订正。教师可以从高频错项打开原题，补充讲解，再看哪些学生仍需要帮助。**v1.4** 支持在不打断学习进度的情况下修改反馈，还能在结课时收取销售简报，对照两版作品给出评语。

![教师对照两版简报。学生补回缺失地区的 70 元，合计从 1,080 元变为 1,150 元。](docs/images/v1.4/zh-project-compare.png)

[周进度](docs/images/v1.3/zh-progress.png) · [课程设计](docs/images/v1.3/zh-design.png) · [学习复盘](docs/images/v1.3/zh-activity.png) · [掌握矩阵](docs/images/v1.3/zh-matrix.png) · [订正明细](docs/images/v1.4/zh-correction-detail.png)

## 用一个真实问题开课

为什么按地区汇总的销售额比明细少了 70 元？学生需要找出对应的已支付订单，解释地区缺失时如何分组，再修订自己的简报。[课前指南](content/courses/python-orders/guide.md) 包含三道不计分自检题和中英文术语表。

| 内置课程包 | 学生任务 |
| --- | --- |
| [Python 数据分析实战 · 从订单到销售报告](content/courses/python-orders/) · 每周 90 分钟，共 4 周 | 清洗 [orders.csv](content/courses/python-orders/orders.csv) 的 18 行合成数据，核对 13 笔有效订单，绘制地区销售图并交付[一页简报](content/courses/python-orders/report.md)。共 12 节课、24 道测验。 |
| [SQL 小实验 · 图书借阅联结](content/courses/library-joins/) · 35 分钟 | 用 [SQLite 样例](content/courses/library-joins/library.sql) 联结三张表，解释为什么两本书能对应三条借阅记录。共 1 节课、2 道题。 |

界面可切换中英文，两套教材均为简体中文。学生在本机运行代码，图表、脚本和原始文件留在本机。作品只提交简报文字和关键数字。测验掌握、个人自评和教师作品评分分别记录。

## 本地启动

建议使用 Node.js 24、npm 和 PostgreSQL 15，Docker Compose 可选。备齐依赖并启动数据库后，模型密钥留空即可在本地完成学习、报表与作品流程。

1. 在仓库根目录运行 `npm run setup`，按三份锁文件安装依赖并生成 Prisma Client。
2. 首次配置时，将 [server/.env.example](server/.env.example) 复制为 `server/.env`，保留已有配置。用 `docker compose up -d db` 启动示例数据库，或将 `DATABASE_URL` 指向本地 PostgreSQL。
3. **已有课程数据时，先[备份并演练升级](docs/verification.md#upgrading-an-existing-database)，跳过所有示例初始化命令。** 使用全新演示库时，在第一个终端执行以下命令。

```sh
npm run db:migrate
npm run db:seed
npm run db:classroom -- --zh
npm run db:projects -- --zh
npm run dev:server
```

4. 在另一个终端运行 `npm run dev:client`，打开 [Skill Tree Tracker](http://127.0.0.1:5173)。遇到连接问题时可检查[数据库](http://127.0.0.1:3001/health)和[协作状态](http://127.0.0.1:3001/collab)。

[前端默认配置](client/.env.example)通过本机 3001 端口连接 HTTP 和 WebSocket。开发环境的 `JWT_SECRET` 留空时使用临时密钥。需要在重启后保留登录状态时，请设置固定的私有值。

## 体验教师和学生两种角色

三条示例命令均可选。`db:seed` 创建一门六节课的 Web 课程和下列本地账号。建议用两个浏览器配置分别登录。想从空白环境开始时，只执行数据库迁移和启动命令，再自行注册教师和学生账号。

| 角色 | 演示邮箱 | 演示密码 |
| --- | --- | --- |
| 教师 | `teacher@example.com` | `teacher123` |
| 学生 | `student@example.com` | `student123` |

**直接体验批阅。** `db:projects` 添加《订单简报 · 作品试教》。打开 **教学管理 → 结课作品**，用课程代号区分同班两名“小林”。打开待复核作品，对照第 1 版和第 2 版。另一份待修改的作品属于演示学生，可以登录学生账号改稿，再由教师逐项查看量表并在课堂核验图表与脚本。同一演示教师已导入 Python 实战课时，命令会跳过，避免覆盖现有课程。

**跟进一次订正。** `db:classroom` 另建六节课的《Python 数据分析》和数据库示例。进入 **Python 数据分析 → 教学管理 → 节点与错题 → 分组统计**。全班 8 人，2 人完课，首答正确 22/31，正式作答 37 次。演示学生答对待订正题目后再自由练习，教师刷新报表，可看到 **首次答错 4 人、已订正 3 人、仍待订正 1 人**。正式作答增至 38 次，首答仍为 22/31。

![订正前，4 人首次答错，其中 2 人已订正、2 人仍待订正](docs/images/v1.4/zh-corrections.png)

**开设自己的课程。** 用新教师账号进入 **课程包**，导入《Python 数据分析实战 · 从订单到销售报告》。重复打开会保留这名教师的修改。按需在第 12 节勾选 **启用结课简报提交**，学生预览后检查并发布，再添加学生。详细操作见[课堂指南](docs/classroom.md#中文课堂操作)。关闭入口时，学生仍可在本机完成课程项目。

如需英文示例，首次执行 `npm run db:classroom` 和 `npm run db:projects` 时省略 `-- --zh`。重复执行会保留已有数据。

## v1.4 更新

| 场景 | 操作与结果 |
| --- | --- |
| 教师改课 | 仅改题序、提示、解析、难度或考查目标时，保留作答进度。更换评分规则时，发布前列出题号和受影响人数，比较沿用掌握与重新学习的后果。 |
| 学生继续学习 | 从周进度、近 7 或 28 天的复盘进入具体错题。重连后刷新进度，网络重发可取回原回执。教师改课期间，未保存笔记和自检暂存在当前工作区。 |
| 教学管理 | 按班级、版本和周次查看订正名单，导出成绩、掌握矩阵和选项分布三类 CSV。历史题组按当前班级汇总。下载 HTML 结课报告，可固定当时的名单与结果。 |
| 结课简报 | 学生保存私人草稿，预览后提交固定版本。教师可以退回修改或确认通过。试点默认关闭，只在原订单课程包中提供。 |
| 恢复与保护 | 恢复确认只对应预览过的快照，已发布课程至少保留一节课。课程设计草稿超限时暂停保存，可下载私有 JSON 备份，手工取回内容。 |

## 仓库结构

| 目录 | 内容 |
| --- | --- |
| [client/](client/README.md) | React、Vite 和 React Flow。包含学习、课程设计、技能树、报表与作品批阅界面。 |
| [server/](server/README.md) | NestJS、Prisma、PostgreSQL 和 Hocuspocus。另有[本地接口示例](server/api-test.http)。 |
| [content/courses/](content/courses/) | 原创课程清单、课节、题库、合成数据和本地练习。 |
| [tests/browser/](tests/browser/) · [tests/content/](tests/content/) | 浏览器流程和教材独立核算。 |
| [docs/](docs/README.md) | 课堂指南、接口、[版本记录](docs/releases/)和[历史归档](docs/archive/)。 |

在根目录运行 `npm run lint`、`npm test`、`npm run build`。配置独立测试库后，用 `npm run test:classroom` 核对模拟班数据、完整课程和可选作品示例。[验收指南](docs/verification.md)还列出了接口、浏览器、协作测试、教材核对、性能基准和[持续集成检查](.github/workflows/ci.yml)。
