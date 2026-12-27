import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

const title = z.string().trim().min(1).max(160);
const description = z.string().trim().max(4000);
const audience = z.enum(['open', 'enrolled']);
const timeZone = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((value) => {
    if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(value)) return false;
    try {
      new Intl.DateTimeFormat('en', { timeZone: value }).format(0);
      return true;
    } catch {
      return false;
    }
  }, 'Choose a supported IANA time zone.');
export const courseInput = z
  .object({
    title,
    description: description.optional(),
    audience: audience.optional(),
    timeZone: timeZone.optional(),
  })
  .strict();
export const createInput = courseInput.extend({
  studio: z.boolean().optional(),
});
export const updateInput = courseInput.extend({
  audience,
  expectedUpdatedAt: z.iso.datetime().optional(),
});
export const groupInput = z
  .object({
    name: z.string().trim().min(1).max(80),
    targetDate: z.iso.date().nullable().optional(),
  })
  .strict();
export const enrollmentInput = z
  .object({
    email: z.email().max(255),
    groupId: z.string().min(1).nullable().optional(),
  })
  .strict();
export const rosterNameInput = z
  .object({
    name: z
      .string()
      .trim()
      .max(80)
      .regex(/^[^\r\n]*$/),
    expected: z.string().max(80).nullable(),
  })
  .strict();
export const assignmentInput = z
  .object({ groupId: z.string().min(1).nullable() })
  .strict();
export const accessInput = z
  .object({ canEditOfficialTree: z.boolean() })
  .strict();
export const statusInput = z
  .object({ status: z.enum(['published', 'draft', 'archived']) })
  .strict();
export function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new BadRequestException(result.error.issues.map((i) => i.message));
  return result.data;
}
export type CourseUpdate = z.infer<typeof updateInput>;
export type GroupInput = z.infer<typeof groupInput>;
export type Enrollment = z.infer<typeof enrollmentInput>;
