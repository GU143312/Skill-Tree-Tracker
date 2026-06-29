import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../prisma.service';

@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  async health(@Res({ passthrough: true }) response: Response): Promise<{
    status: 'ok' | 'degraded';
    db: 'connected' | 'disconnected';
  }> {
    const connected = await this.prisma.ensureReady(true);

    response.status(connected ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);

    return {
      status: connected ? 'ok' : 'degraded',
      db: connected ? 'connected' : 'disconnected',
    };
  }
}
