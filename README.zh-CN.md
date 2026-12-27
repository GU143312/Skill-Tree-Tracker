# Skill Tree Tracker

[English](README.md) · [版本记录](docs/releases/v1.1.md) · [验收与升级](docs/verification.md) · [持续集成](.github/workflows/ci.yml)

Skill Tree Tracker 把课程拆成相互关联的知识点。教师用技能树安排先修关系、编写测验，学生可以看到下一步学什么、还缺哪些先修内容。大家使用同一份课程，每个人保留自己的学习记录。

## 1.1 版功能

- **按自己的进度学习**　完成全部先修节点后即可继续。测验需要答对当前题组的每道题，无测验的节点可以自行标记完成。教师可以暂停开放节点。
- **协作编辑**　支持画布、列表搜索和先修选择器。移动节点可撤销、重做，修改文字不会改动位置。只读学生拖动节点只影响当前视图。
- **管理课程与题组**　课程可以设为草稿、发布或归档。支持教师批量出题、逐题审批草稿，最后一题审核通过后再切换新版。换题时可以选择保留已有掌握记录或要求重答。
- **恢复课程**　追加或覆盖大纲前可以预览影响范围。教师可保存命名版本，也可以恢复自动检查点。历史题目和作答记录仍然关联原来的节点。

## 本地启动

使用 Node.js 24、npm 和 PostgreSQL 15。Docker Compose 可选。前端、后端和本地模板都能在没有线上服务和模型密钥的环境中运行。

```sh
npm run setup
docker compose up -d db
```

将 [server/.env.example](server/.env.example) 复制为 `server/.env`。已有 PostgreSQL 时可跳过 Docker，并将 `DATABASE_URL` 改为自己的数据库地址。前端默认使用[本地配置](client/.env.example)。等数据库就绪后执行以下命令。

```sh
npm run db:migrate
npm run db:seed
npm run dev:server
```

在第二个终端运行 `npm run dev:client`，打开[应用](http://127.0.0.1:5173)。可分别检查[接口健康状态](http://127.0.0.1:3001/health)和[协作状态](http://127.0.0.1:3001/collab)。开发环境默认使用进程级临时会话密钥，若希望重启后保持登录，请自行设置固定且保密的 `JWT_SECRET`。

### 试用示例课程

可选的 `db:seed` 会创建含六个节点的 **Web Development Bootcamp**，已有账号和课程会保留。在全新开发库中可用以下账号体验。

| 角色 | 邮箱 | 密码 |
| --- | --- | --- |
| 教师 | `teacher@example.com` | `teacher123` |
| 学生 | `student@example.com` | `student123` |

用两个独立的浏览器会话分别登录。学生完成 React Basics 后，只有本人进度发生变化。教师可以先保存一个版本，再调整课程大纲。未配置外部模型时，生成的题目和大纲来自本地示例模板，发布前请核对内容。

## 目录和开发命令

| 目录 | 内容 |
| --- | --- |
| [client/](client/) | React、TypeScript、Vite 和 React Flow 前端 |
| [server/](server/) | NestJS 接口、Prisma、PostgreSQL 和 Hocuspocus 协作服务 |
| [tests/browser/](tests/browser/) | 多会话 Chrome 回归测试 |
| [docs/](docs/) | [验收与迁移](docs/verification.md)、[版本记录](docs/releases/v1.1.md)和[早期资料](docs/archive/) |

在根目录运行 `npm run lint`、`npm test` 和 `npm run build`。请使用独立的临时数据库运行[端到端与浏览器测试](docs/verification.md)。升级已有课程前，请先查看[数据库升级步骤](docs/verification.md#upgrading-an-existing-database)。这些检查都不依赖线上部署或真实模型。
