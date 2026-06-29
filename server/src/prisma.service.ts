import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        '❌ DATABASE_URL environment variable is not set. ' +
          'Please ensure .env file is loaded before constructing PrismaService.',
      );
    }

    const pool = new Pool({ connectionString });
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
  }

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log(
        '📦 Successfully connected to PostgreSQL via Prisma 7 Adapter',
      );
    } catch (error) {
      this.logger.error('❌ Failed to connect to the database', error);
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    await this.pool.end();
  }

  async ensureReady(strict: boolean = true): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      this.logger.error('Database is not ready', error);
      return !strict;
    }
  }

  async findDocumentByName(name: string): Promise<Uint8Array | null> {
    const document = await this.document.findUnique({ where: { name } });
    return document ? document.data : null;
  }

  async saveDocument(
    name: string,
    data: Buffer,
  ): Promise<{ persisted: boolean; bytes: number }> {
    const prismaSafeData = new Uint8Array(data);
    const document = await this.document.upsert({
      where: { name },
      update: { data: prismaSafeData },
      create: { name, data: prismaSafeData },
    });
    return {
      persisted: true,
      bytes: document.data.byteLength,
    };
  }
}
