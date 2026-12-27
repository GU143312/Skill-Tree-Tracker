import { z } from 'zod';

export const userRoleSchema = z.enum(['student', 'teacher']);

export const registerBodySchema = z
  .object({
    email: z.string().trim().email().max(255),
    displayName: z.string().trim().min(1).max(80),
    password: z.string().trim().min(6).max(128),
    role: userRoleSchema,
  })
  .strict();

export const loginBodySchema = z
  .object({
    email: z.string().trim().email().max(255),
    password: z.string().trim().min(1).max(128),
  })
  .strict();
