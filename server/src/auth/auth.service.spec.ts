import {
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const prisma = {
    $transaction: jest.fn(),
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
    ensureReady: jest.fn().mockResolvedValue(true),
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  };

  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(
      (work: (tx: typeof prisma) => Promise<unknown>) => work(prisma),
    );
    service = new AuthService(prisma as never);
  });

  it('returns an access token for a valid demo login', async () => {
    const passwordHash = service.buildPasswordHash('teacher123');
    prisma.user.findUnique.mockResolvedValue({
      id: 'teacher-1',
      email: 'teacher@example.com',
      passwordHash,
      displayName: 'Demo Teacher',
      role: 'teacher',
    });

    const result = await service.validateLogin(
      'teacher@example.com',
      'teacher123',
    );

    expect(result.accessToken).toBeTruthy();
    expect(result.user).toMatchObject({
      userId: 'teacher-1',
      email: 'teacher@example.com',
      displayName: 'Demo Teacher',
      role: 'teacher',
    });
  });

  it('rejects a login when the password is invalid', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'teacher-1',
      email: 'teacher@example.com',
      passwordHash: service.buildPasswordHash('teacher123'),
      displayName: 'Demo Teacher',
      role: 'teacher',
    });

    await expect(
      service.validateLogin('teacher@example.com', 'wrong-password'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('loads the current user from the database', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'student-1',
      email: 'student@example.com',
      passwordHash: service.buildPasswordHash('student123'),
      displayName: 'Demo Student',
      role: 'student',
    });

    await expect(service.getCurrentUser('student-1')).resolves.toMatchObject({
      userId: 'student-1',
      email: 'student@example.com',
      role: 'student',
    });
  });

  it('normalizes unsupported legacy roles to student in auth payloads', async () => {
    const passwordHash = service.buildPasswordHash('legacy123');
    prisma.user.findUnique.mockResolvedValue({
      id: 'legacy-1',
      email: 'legacy@example.com',
      passwordHash,
      displayName: 'Legacy User',
      role: 'designer',
    });

    const result = await service.validateLogin(
      'legacy@example.com',
      'legacy123',
    );

    expect(result.user).toMatchObject({
      userId: 'legacy-1',
      role: 'student',
    });

    const verified = service.verifyAccessToken(result.accessToken);
    expect(verified.role).toBe('student');
  });

  it('throws when the current user is missing', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.getCurrentUser('missing-user')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('registers a new account and returns an access token', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.user.create.mockResolvedValue({
      id: 'new-user-1',
      email: 'newuser@example.com',
      passwordHash: service.buildPasswordHash('newpass123'),
      displayName: 'New User',
      role: 'student',
    });

    const result = await service.register({
      email: 'newuser@example.com',
      password: 'newpass123',
      displayName: 'New User',
      role: 'student',
    });

    expect(result.accessToken).toBeTruthy();
    expect(result.user).toMatchObject({
      email: 'newuser@example.com',
      displayName: 'New User',
      role: 'student',
    });
    expect(prisma.user.create).toHaveBeenCalled();
  });

  it('rejects register when email already exists', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'existing-user',
      email: 'student@example.com',
      passwordHash: service.buildPasswordHash('student123'),
      displayName: 'Existing Student',
      role: 'student',
    });

    await expect(
      service.register({
        email: 'student@example.com',
        password: 'newpass123',
        displayName: 'Another Name',
        role: 'student',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects register when displayName already exists', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.$queryRaw.mockResolvedValue([{ id: 'existing-user' }]);

    await expect(
      service.register({
        email: 'brandnew@example.com',
        password: 'newpass123',
        displayName: 'Demo Teacher',
        role: 'teacher',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
