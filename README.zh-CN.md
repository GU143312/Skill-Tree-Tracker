# Skill Tree Tracker

[English](README.md) · [v1.2 更新记录](docs/releases/v1.2.md) · [验收与升级](docs/verification.md) · [开发指南](docs/architecture.md)

Skill Tree Tracker 把课程画成一棵由知识点和先修关系组成的技能树。学生选定目标，就能看到下一步学什么。教师可以编排课程、审核题目，也能从班级数据里找出学生容易卡住的地方。

![学生在 Python 数据分析技能树上查看目标路径和答错后的提示](docs/images/zh-graph.png)

## v1.2 可以做什么

| 学生 | 教师 |
| --- | --- |
| 从上次学习的位置继续，按目标查看缺少的先修节点。支持画布、键盘列表和手机阅读面板。 | 创建课程，选择向所有学生发布或仅对名单开放。按班级管理学生和目标日期。 |
| 在错题本中重新作答。答错后可查看提示，答对后可查看解析，订正后还能继续练习，不会重复计分。 | 批量编写测验，修改生成的草稿，逐题审核后整组发布。换题时可以保留已有掌握记录或要求重答。 |
| 收藏节点、记私人笔记，或把课程结构复制成可自行编辑的个人路径。个人路径单独记录进度。 | 按班级与课程版本查看掌握率、首次答对率、高频错题和常见错误选项，导出 UTF-8 成绩表。 |

[v1.1](docs/releases/v1.1.md) 已完成个人进度隔离、版本恢复和多人协作修复。课程结构由班级共享，成绩、笔记和目标按账号保存。只读学生拖动节点只影响自己的当前视图。

[学习中心](docs/images/zh-learning.png) · [教学报表](docs/images/zh-teaching.png) · [手机答题](docs/images/zh-lesson.png)

## 本地启动

推荐使用 Node.js 24、npm 和 PostgreSQL 15。Docker Compose 可选。安装时需要取得锁文件中的依赖。前后端与本地模板都可以在不配置外部模型密钥的情况下运行。

1. 在仓库根目录运行 `npm run setup`，安装根目录、服务端和客户端依赖，并生成 Prisma Client。
2. 将 [server/.env.example](server/.env.example) 复制为 `server/.env`。已有个人配置时请保留原文件。若要使用示例配置对应的数据库，运行 `docker compose up -d db`。已有本机 PostgreSQL 时，直接将 `DATABASE_URL` 指向开发库。
3. 等数据库就绪后，在第一个终端执行下列命令。升级已有数据库前先看[升级步骤](docs/verification.md#upgrading-an-existing-database)，真实数据无需运行两条示例初始化命令。

```sh
npm run db:migrate
npm run db:seed
npm run db:classroom -- --zh
npm run dev:server
```

4. 在第二个终端运行 `npm run dev:client`，打开 [Skill Tree Tracker](http://127.0.0.1:5173)。如果无法连接，可以查看[数据库健康状态](http://127.0.0.1:3001/health)和[协作状态](http://127.0.0.1:3001/collab)。

[前端默认配置](client/.env.example)指向本地 API 和同端口的 WebSocket 服务。开发模式下，空白的 `JWT_SECRET` 会使用进程级临时密钥。如果需要重启后保持登录，请在服务端配置固定且保密的密钥。

## 体验两个角色

`db:seed` 会创建带六个节点的 Web Development Bootcamp。可选的 `db:classroom` 再加入两门示例课程，其中 Python 数据分析包含模拟班级和学习记录。若想使用英文课程内容，请在首次创建班级时运行 `npm run db:classroom`。重复执行会保留之前的内容和学习记录。

| 本地示例账号 | 邮箱 | 密码 |
| --- | --- | --- |
| 教师 | `teacher@example.com` | `teacher123` |
| 学生 | `student@example.com` | `student123` |

建议在两个独立的浏览器会话里分别登录。教师打开 **Python 数据分析 → 教学管理**，初始数据应为 8 人中 7 人开始、2 人完成，31 次首次作答有 22 次正确。学生可以从错题本订正 **分组统计**，再做一次自由练习。刷新教师报表，正式作答次数只增加一次，首次答对率保持不变。

本地生成的大纲和题目供教师修改、审核。导入大纲前可以检查周次、先修关系和受影响的内容。覆盖技能树时系统会先保存版本，原有作答仍关联原节点。

## 目录和开发入口

| 目录 | 用途 |
| --- | --- |
| [client/](client/) | React、TypeScript、Vite 和 React Flow 前端，按业务功能拆分 |
| [server/](server/) | NestJS 接口、Prisma、PostgreSQL、Hocuspocus 和本地示例数据 |
| [tests/browser/](tests/browser/) | 生产构建下的独立浏览器会话测试 |
| [docs/](docs/) | [架构与接口](docs/architecture.md)、[验收与迁移](docs/verification.md)、[版本记录](docs/releases/)和[早期资料](docs/archive/) |
| [.github/workflows/ci.yml](.github/workflows/ci.yml) | 拉取请求和主分支检查 |

在根目录运行 `npm run lint`、`npm test` 和 `npm run build`。独立测试库、浏览器验收、协作测试和 `npm run benchmark:learning` 的运行方法见[验收指南](docs/verification.md)。这些检查不需要线上部署或真实模型。
