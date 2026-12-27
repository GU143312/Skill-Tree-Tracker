import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { User } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { hashPassword, signJwt, verifyJwt, verifyPassword } from './auth.utils';
import type { AuthUser, UserRole } from './auth.types';

type AuthPayload = {
  sub: string;
  email: string;
  role: UserRole;
  displayName: string;
};

type RegisterInput = {
  email: string;
  password: string;
  displayName: string;
  role: UserRole;
};

function normalizeRole(role: string): UserRole {
  if (role === 'teacher' || role === 'student') {
    return role;
  }

  return 'student';
}

const sessionKey = randomUUID();
function configuredSecret() {
  const value = process.env.JWT_SECRET?.trim();
  if (!value && process.env.NODE_ENV === 'production')
    throw new Error('Set JWT_SECRET for production.');
  return value || sessionKey;
}

@Injectable()
export class AuthService {
  private readonly jwtSecret = configuredSecret();
  private readonly jwtTtlSeconds = Number(
    process.env.JWT_TTL_SECONDS || 60 * 60 * 12,
  );

  constructor(private readonly prisma: PrismaService) {}

  private async ensureDatabaseReady() {
    if (await this.prisma.ensureReady(true)) {
      return;
    }

    throw new ServiceUnavailableException(
      'Database is unavailable. Please start PostgreSQL and verify DATABASE_URL.',
    );
  }

  private mapUser(user: User): AuthUser {
    return {
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      role: normalizeRole(user.role),
    };
  }

  private buildPayload(user: User): AuthPayload {
    return {
      sub: user.id,
      email: user.email,
      role: normalizeRole(user.role),
      displayName: user.displayName,
    };
  }

  async validateLogin(email: string, password: string) {
    await this.ensureDatabaseReady();

    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });

    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const token = signJwt(
      this.buildPayload(user),
      this.jwtSecret,
      this.jwtTtlSeconds,
    );

    return {
      accessToken: token,
      user: this.mapUser(user),
    };
  }

  async register(params: RegisterInput) {
    await this.ensureDatabaseReady();

    const email = params.email.trim().toLowerCase();
    const password = params.password.trim();
    const displayName = params.displayName.trim();
    const role = normalizeRole(params.role);

    if (!email || !password || !displayName) {
      throw new BadRequestException(
        'Email, password, and displayName are required.',
      );
    }

    if (password.length < 6) {
      throw new BadRequestException('Password must be at least 6 characters.');
    }

    const existingByEmail = await this.prisma.user.findUnique({
      where: { email },
    });
    if (existingByEmail) {
      throw new ConflictException('Email is already registered.');
    }

    const passwordHash = hashPassword(password);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        // The legacy database index is case-sensitive. Serialize sign-ups
        // for one folded name before checking it across application instances.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(lower(${displayName}), 1))`;
        const [existing] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "User" WHERE lower(name) = lower(${displayName}) LIMIT 1`;
        if (existing)
          throw new ConflictException('Display name is already taken.');
        return tx.user.create({
          data: { email, passwordHash, displayName, role },
        });
      });

      const token = signJwt(
        this.buildPayload(user),
        this.jwtSecret,
        this.jwtTtlSeconds,
      );

      return {
        accessToken: token,
        user: this.mapUser(user),
      };
    } catch (error) {
      const prismaError = error as { code?: string };
      if (prismaError.code === 'P2002') {
        throw new ConflictException('Email or display name already exists.');
      }
      throw error;
    }
  }

  async getCurrentUser(userId: string) {
    await this.ensureDatabaseReady();

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(`User ${userId} was not found.`);
    }

    return this.mapUser(user);
  }

  verifyAccessToken(token: string): AuthUser {
    const payload = verifyJwt(token, this.jwtSecret) as Partial<AuthPayload>;

    if (
      !payload.sub ||
      !payload.email ||
      !payload.role ||
      !payload.displayName
    ) {
      throw new UnauthorizedException('Token payload is invalid.');
    }

    return {
      userId: payload.sub,
      email: payload.email,
      role: normalizeRole(payload.role),
      displayName: payload.displayName,
    };
  }

  buildPasswordHash(password: string) {
    return hashPassword(password);
  }
}
