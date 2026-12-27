import 'dotenv/config';
import type { ErrorRequestHandler } from 'express';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { HocusPocusService } from './collab/hocuspocus.service';
import type { IncomingMessage, Server as HttpServer } from 'http';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';

type HocuspocusConnectionHandler = {
  handleConnection: (webSocket: WebSocket, request: IncomingMessage) => void;
};

type HocuspocusServerWithInternalHandler = {
  hocuspocus?: HocuspocusConnectionHandler;
};

function getHocuspocusConnectionHandler(
  server: HocusPocusService['server'],
): HocuspocusConnectionHandler | null {
  const maybeServer = server as unknown as HocuspocusServerWithInternalHandler;
  return maybeServer.hocuspocus?.handleConnection
    ? maybeServer.hocuspocus
    : null;
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.enableCors();
  const maxBytes = 3 * 1024 * 1024;
  app.useBodyParser('json', { limit: maxBytes });
  const explainLimit: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    next,
  ) => {
    if (
      typeof error === 'object' &&
      error &&
      'type' in error &&
      error.type === 'entity.too.large'
    ) {
      res.status(413).json({
        statusCode: 413,
        maxBytes,
        message:
          '请求超过 3 MiB，请先导出备份，再缩短示例或拆分课程。 · The request exceeds 3 MiB. Export a backup, then shorten examples or split the course.',
      });
      return;
    }
    next(error);
  };
  app.use(explainLimit);

  const port = Number(process.env.PORT) || 3001;
  const host = process.env.HOST?.trim() || '127.0.0.1';

  try {
    await app.listen(port, host);
    console.log(`服务运行在：http://${host}:${port}`);
  } catch (err) {
    const error = err as { code?: string };
    if (error.code === 'EADDRINUSE') {
      console.error(
        `端口 ${port} 已被占用。请释放该端口或设置环境变量 PORT 使用其它端口。`,
      );
    }
    throw err;
  }

  // 将 /collab 路径的 WebSocket upgrade 请求转发给 HocusPocus
  const hocuspocus = app.get(HocusPocusService);
  const httpServer: HttpServer = app.getHttpServer();
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host}`);
    if (url.pathname === '/collab' && hocuspocus.server) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        const internalServer = getHocuspocusConnectionHandler(
          hocuspocus.server,
        );
        if (!internalServer) {
          console.error(
            'HocusPocus upgrade failed: handleConnection() is unavailable on current server instance.',
          );
          ws.close(1011, 'Collaboration service temporarily unavailable');
          return;
        }

        try {
          internalServer.handleConnection(ws, request);
        } catch (error) {
          console.error('HocusPocus upgrade handler crashed', error);
          ws.close(1011, 'Collaboration service error');
        }
      });
    }
  });

  console.log(`HocusPocus WebSocket 协作路径：ws://${host}:${port}/collab`);
}

bootstrap().catch((err) => {
  console.error('应用启动异常', err);
  process.exit(1);
});
