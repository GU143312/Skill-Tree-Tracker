import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Database } from '@hocuspocus/extension-database';
import { Server } from '@hocuspocus/server';
import { PrismaService } from '../prisma.service';
import { AuthService } from '../auth/auth.service';
import { canRead, graphAccess } from '../tree/graph-state';

@Injectable()
export class HocusPocusService implements OnModuleInit, OnModuleDestroy {
  private instance?: Server;
  private readonly logger = new Logger(HocusPocusService.name);
  private lastWriteAt: Date | null = null;
  private lastWriteFailed = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  get server() {
    return this.instance;
  }

  published(treeId: string, revision: number) {
    // A teacher in the studio has no graph socket. Wake only existing viewers,
    // who must fetch the committed graph using their own access rights.
    try {
      this.instance?.hocuspocus.documents
        .get('updates:' + treeId)
        ?.getMap<number>('changes')
        .set('published', revision);
    } catch {
      this.logger.warn(
        'Publication committed. Viewers will refresh on the next version check.',
      );
    }
  }

  async status() {
    const enabled = Boolean(this.instance);
    const connected = enabled && (await this.prisma.ensureReady());
    return {
      protocol: 'websocket',
      status: !enabled
        ? 'disabled'
        : connected && !this.lastWriteFailed
          ? 'ready'
          : 'degraded',
      enabled,
      storage: !enabled ? 'disabled' : connected ? 'connected' : 'disconnected',
      lastWriteAt: this.lastWriteAt,
      lastWriteFailed: this.lastWriteFailed,
    };
  }

  onModuleInit() {
    if (
      ['1', 'true', 'yes'].includes(
        process.env.DISABLE_HOCUSPOCUS?.trim().toLowerCase() ?? '',
      )
    )
      return;
    this.instance = new Server({
      extensions: [
        new Database({
          fetch: ({ documentName }) =>
            this.prisma.findDocumentByName(documentName),
          store: async ({ documentName, state }) => {
            try {
              const saved = await this.prisma.saveDocument(documentName, state);
              this.lastWriteFailed = !saved.persisted;
              if (saved.persisted) this.lastWriteAt = new Date();
            } catch (error) {
              this.lastWriteFailed = true;
              this.logger.warn(
                'Could not persist the collaboration notification document.',
              );
              throw error;
            }
          },
        }),
      ],
      onAuthenticate: async ({ documentName, token }) => {
        if (
          process.env.NODE_ENV !== 'production' &&
          process.env.COLLAB_TEST_MODE === 'true' &&
          documentName.startsWith('test:')
        )
          return { test: true };
        if (!documentName.startsWith('updates:'))
          throw new Error('Unknown document.');
        const user = this.auth.verifyAccessToken(token);
        const tree = await this.prisma.tree.findUnique({
          where: { id: documentName.slice('updates:'.length) },
          include: graphAccess(user.userId),
        });
        if (!tree || !canRead(user, tree))
          throw new Error('Course is not available.');
        return { userId: user.userId };
      },
    });
  }

  async onModuleDestroy() {
    const server = this.instance;
    this.instance = undefined;
    await server?.destroy();
  }
}
