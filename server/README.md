## Real-time sync notes

- HTTP API runs on port 3001.
- HocusPocus runs on ws://localhost:3002.
- The local default database is postgresql://admin:password123@localhost:5432/skill_tree_dev?schema=public.
- Collaborative document names follow tree:{treeId}. The default smoke-test document is tree:demo.
- Tree, Node, Edge remain relational data owned by the REST API and DAG validation.
- Realtime canvas state is restored from the Document snapshot table through HocusPocus.
- If PostgreSQL is unavailable, the server still starts and allows temporary realtime sync without persistence.

### Local startup

Copy server/.env.example to server/.env if you need to recreate the local env file.

```bash
npm install
npm run prisma:generate
npx prisma migrate deploy
npm run start:dev
```

### Smoke test

1. Start the server in the server directory.
2. Open yjs_demo.html in two browser windows and confirm the text stays in sync.
3. Start the client with npm run dev and open two app windows with the same treeId query param to confirm React Flow changes sync.

### Persistence restart verification

Use this two-step script flow to verify that the latest canvas snapshot can be restored from PostgreSQL after a server restart.

For CI-style automation, `npm run test:collab:suite` starts an isolated backend,
runs the realtime latency/conflict/offline checks, then writes a Yjs snapshot,
restarts the backend, and reads the snapshot back from PostgreSQL.

1. Start PostgreSQL and then start the server (`npm run start:dev`).
  - If port 3002 is occupied, run with an alternate collab port:

```bash
HOCUSPOCUS_PORT=3102 npm run start:dev
```
2. Write a deterministic Yjs snapshot:

```bash
npm run test:yjs:write -- persistence-smoke
```

If you changed the collab port, pass it to the script:

```bash
WS_URL=ws://localhost:3102 npm run test:yjs:write -- persistence-smoke
```

3. Stop the server process.
4. Start the server again (`npm run start:dev`).
5. Read and compare the persisted snapshot:

```bash
npm run test:yjs:read -- persistence-smoke
```

If you changed the collab port, pass it to the script:

```bash
WS_URL=ws://localhost:3102 npm run test:yjs:read -- persistence-smoke
```

Expected output:

- `WRITE_OK ...` and `WRITE_MARKER ...` in step 2.
- `READ_OK ...` in step 5.

If step 5 fails, inspect server logs for `Stored Y.Doc snapshot to DB` and `Loaded Y.Doc snapshot from DB` messages.

If logs contain `ECONNREFUSED` from Prisma queries, the database is unreachable and persistence is disabled until DB connectivity is restored.

<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
