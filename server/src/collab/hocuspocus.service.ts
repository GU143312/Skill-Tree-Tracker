//HocusPocus 协作服务 – 挂载到 NestJS HTTP server 的 /collab 路径
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Database } from '@hocuspocus/extension-database';
import { Server } from '@hocuspocus/server';
import { PrismaService } from '../prisma.service';

type CollabUser = {
  userId: string;
  userName: string;
  userRole: string;
};

const anonymousUser: CollabUser = {
  userId: 'anonymous:server',
  userName: 'Anonymous User',
  userRole: 'guest',
};

// NestJS服务，实现启动/销毁生命周期，确保HocusPocus随项目启动/关闭
@Injectable()
export class HocusPocusService implements OnModuleInit, OnModuleDestroy {
  private hocuspocusServer!: Server;
  private readonly logger = new Logger(HocusPocusService.name);

  constructor(private readonly prisma: PrismaService) {}

  private normalizeDocumentName(documentName?: string) {
    if (!documentName || !documentName.trim()) {
      return 'tree:demo';
    }

    const trimmedName = documentName.trim();
    return trimmedName.includes(':') ? trimmedName : `tree:${trimmedName}`;
  }

  private extractConnectionMeta(data: unknown): {
    socketId: string;
    documentName: string;
    user: CollabUser;
  } {
    const payload = data as {
      context?: { socket?: { id?: string }; user?: Partial<CollabUser> };
      documentName?: string;
      socketId?: string;
    };

    return {
      socketId: payload.socketId ?? payload.context?.socket?.id ?? 'unknown',
      documentName: this.normalizeDocumentName(payload.documentName),
      user: this.normalizeUser(payload.context?.user),
    };
  }

  private normalizeUser(user?: Partial<CollabUser> | null): CollabUser {
    const userId = user?.userId?.trim();
    const userName = user?.userName?.trim();
    const userRole = user?.userRole?.trim();

    return {
      userId: userId || anonymousUser.userId,
      userName: userName || anonymousUser.userName,
      userRole: userRole || anonymousUser.userRole,
    };
  }

  private extractContextUser(context: unknown): Partial<CollabUser> | null {
    if (!context || typeof context !== 'object') {
      return null;
    }

    const { user } = context as { user?: unknown };
    if (!user || typeof user !== 'object') {
      return null;
    }

    const rawUser = user as Record<string, unknown>;

    return {
      userId: typeof rawUser.userId === 'string' ? rawUser.userId : undefined,
      userName:
        typeof rawUser.userName === 'string' ? rawUser.userName : undefined,
      userRole:
        typeof rawUser.userRole === 'string' ? rawUser.userRole : undefined,
    };
  }

  private parseUserToken(token?: string | null): CollabUser {
    if (!token?.trim()) {
      return anonymousUser;
    }

    try {
      const parsed = JSON.parse(token) as Partial<CollabUser>;
      return this.normalizeUser(parsed);
    } catch {
      this.logger.warn('Yjs协作身份 token 解析失败，已降级为匿名用户');
      return anonymousUser;
    }
  }

  private formatConnectionLog(
    action: string,
    meta: { socketId: string; documentName: string; user: CollabUser },
  ) {
    const { socketId, documentName, user } = meta;

    return `${action} socketId=${socketId} documentName=${documentName} userId=${user.userId} userName=${user.userName} userRole=${user.userRole}`;
  }

  private formatDocumentLog(
    action: string,
    meta: { documentName: string; bytes?: number; user?: CollabUser },
  ) {
    const user = this.normalizeUser(meta.user);
    const bytes = typeof meta.bytes === 'number' ? ` bytes=${meta.bytes}` : '';

    return `${action} documentName=${meta.documentName}${bytes} userId=${user.userId} userName=${user.userName} userRole=${user.userRole}`;
  }

  private shouldDisableInCurrentProcess(): boolean {
    const disabled = process.env.DISABLE_HOCUSPOCUS?.trim().toLowerCase();
    return disabled === '1' || disabled === 'true' || disabled === 'yes';
  }

  private resolvePort(value: string | undefined, fallback: number): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }
    return Math.floor(parsed);
  }

  /** Expose the underlying hocuspocus server so main.ts can forward upgrades */
  get server(): Server | undefined {
    return this.hocuspocusServer;
  }

  // 项目启动时初始化HocusPocus（不再自己监听端口）
  async onModuleInit() {
    if (this.shouldDisableInCurrentProcess()) {
      this.logger.log(
        'HocusPocus(Yjs)协作服务已按环境变量 DISABLE_HOCUSPOCUS 跳过启动。',
      );
      return;
    }

    const persistenceReady = await this.prisma.ensureReady();

    // 创建HocusPocus服务实例（无端口，由 main.ts 通过 HTTP upgrade 转发）
    this.hocuspocusServer = new Server({
      extensions: [
        new Database({
          fetch: async ({ context, documentName }) => {
            const normalizedName = this.normalizeDocumentName(documentName);
            const document =
              await this.prisma.findDocumentByName(normalizedName);
            const user = this.normalizeUser(this.extractContextUser(context));

            if (document) {
              this.logger.debug(
                this.formatDocumentLog('Loaded Y.Doc snapshot from DB', {
                  documentName: normalizedName,
                  bytes: document.byteLength,
                  user,
                }),
              );
            } else {
              this.logger.debug(
                this.formatDocumentLog(
                  'No Y.Doc snapshot found in DB, waiting for first write',
                  {
                    documentName: normalizedName,
                    user,
                  },
                ),
              );
            }

            return document;
          },
          store: async ({ context, documentName, state }) => {
            const normalizedName = this.normalizeDocumentName(documentName);
            const result = await this.prisma.saveDocument(
              normalizedName,
              state,
            );
            const user = this.normalizeUser(this.extractContextUser(context));

            if (result.persisted) {
              this.logger.debug(
                this.formatDocumentLog('Stored Y.Doc snapshot to DB', {
                  documentName: normalizedName,
                  bytes: result.bytes,
                  user,
                }),
              );
            } else {
              this.logger.warn(
                this.formatDocumentLog(
                  'Skipped Y.Doc persistence: database unavailable, in memory only',
                  {
                    documentName: normalizedName,
                    bytes: result.bytes,
                    user,
                  },
                ),
              );
            }
          },
        }),
      ],
      // 客户端连接成功回调（复用你之前的连接日志习惯）
      onConnect: (data: unknown) => {
        const meta = this.extractConnectionMeta(data);
        this.logger.log(
          this.formatConnectionLog('Yjs协作客户端连接成功', meta),
        );

        return Promise.resolve();
      },
      onAuthenticate: (data: unknown) => {
        const payload = data as {
          token?: string;
          socketId?: string;
          documentName?: string;
        };
        const user = this.parseUserToken(payload.token);
        const meta = {
          socketId: payload.socketId ?? 'unknown',
          documentName: this.normalizeDocumentName(payload.documentName),
          user,
        };

        this.logger.log(
          this.formatConnectionLog('Yjs协作客户端认证通过', meta),
        );
        return Promise.resolve({ user });
      },
      // 客户端断开连接回调
      onDisconnect: (data: unknown) => {
        const meta = this.extractConnectionMeta(data);
        this.logger.log(
          this.formatConnectionLog('Yjs协作客户端断开连接', meta),
        );

        return Promise.resolve();
      },
    });

    this.logger.log(
      'HocusPocus(Yjs)协作服务已初始化，等待 HTTP upgrade 转发到 /collab 路径。',
    );
    this.logger.log(
      persistenceReady
        ? 'Yjs persistence is active.'
        : 'Yjs persistence is disabled until the database becomes reachable.',
    );
  }

  // 项目关闭时销毁HocusPocus服务
  async onModuleDestroy() {
    if (this.hocuspocusServer) {
      await this.hocuspocusServer.destroy();
      this.logger.log(`HocusPocus(Yjs)协作服务已关闭`);
    }
  }
}
