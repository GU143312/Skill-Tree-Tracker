import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AuthService } from './auth/auth.service';
import { PrismaService } from './prisma.service';

@Injectable()
export class DemoSeedService implements OnModuleInit {
  private readonly logger = new Logger(DemoSeedService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  async onModuleInit() {
    if (!(await this.prisma.ensureReady())) {
      this.logger.warn(
        'Skipping demo account seed because database is unavailable.',
      );
      return;
    }

    const demoUsers = [
      {
        email: 'teacher@example.com',
        password: 'teacher123',
        displayName: 'Demo Teacher',
        role: 'teacher',
      },
      {
        email: 'student@example.com',
        password: 'student123',
        displayName: 'Demo Student',
        role: 'student',
      },
    ];

    try {
      await this.prisma.user.updateMany({
        where: { role: 'designer' },
        data: { role: 'teacher' },
      });

      for (const demoUser of demoUsers) {
        await this.prisma.user.upsert({
          where: { email: demoUser.email },
          update: {
            passwordHash: this.authService.buildPasswordHash(demoUser.password),
            displayName: demoUser.displayName,
            role: demoUser.role,
          },
          create: {
            email: demoUser.email,
            passwordHash: this.authService.buildPasswordHash(demoUser.password),
            displayName: demoUser.displayName,
            role: demoUser.role,
          },
        });
      }

      this.logger.log(
        'Demo accounts are ready: teacher@example.com and student@example.com',
      );
    } catch (error) {
      this.logger.warn(
        'Skipping demo account seed because user table is currently unreachable.',
      );
      this.logger.debug(String(error));
    }
  }
}
