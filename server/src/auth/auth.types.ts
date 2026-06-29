import type { Request } from 'express';

export type UserRole = 'teacher' | 'student';

export type AuthUser = {
  userId: string;
  email: string;
  displayName: string;
  role: UserRole;
};

export type AuthenticatedRequest = Request & {
  user?: AuthUser;
};
