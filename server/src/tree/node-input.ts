import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { asMetadata } from './graph-state';

const metadata = z.object({
  label: z.string().trim().min(1).max(200).optional(),
  subtitle: z.string().trim().max(250).nullable().optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  week: z.number().int().min(1).max(52).nullable().optional(),
  objective: z.string().trim().max(5000).optional(),
  estimatedMinutes: z.number().int().min(0).max(600).optional(),
  tags: z.array(z.string().max(100)).max(40).optional(),
  position: z
    .object({ x: z.number().finite(), y: z.number().finite() })
    .optional(),
  // Accepted for legacy clients only. Personal progress is never supplied by an editor.
  status: z.enum(['available', 'locked', 'mastered']).optional(),
});
const input = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    metadata: metadata.optional(),
    manualLocked: z.boolean().optional(),
    expectedEditRevision: z.number().int().nonnegative().optional(),
    expectedPositionRevision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type NodePatch = {
  title?: string;
  metadata?: Record<string, unknown>;
  manualLocked?: boolean;
  expectedEditRevision?: number;
  expectedPositionRevision?: number;
};
export function parseNodeInput(value: NodePatch, old: Prisma.JsonValue = null) {
  const result = input.safeParse(value);
  if (!result.success)
    throw new BadRequestException('Invalid node details or coordinates.');
  const patch = result.data;
  const fields = patch.metadata ?? {};
  const title = patch.title ?? fields.label;
  const next: Prisma.JsonObject = { ...asMetadata(old), ...fields };
  delete next.status;
  if (title) next.label = title;
  if (fields.subtitle === null) next.subtitle = '';
  if (fields.description === null) next.description = '';
  if (
    next.lesson &&
    !Array.isArray(next.lesson) &&
    typeof next.lesson === 'object'
  ) {
    next.lesson = {
      ...next.lesson,
      ...(fields.week !== undefined ? { week: fields.week } : {}),
      ...(fields.objective !== undefined
        ? { objective: fields.objective }
        : {}),
      ...(fields.estimatedMinutes !== undefined
        ? { minutes: fields.estimatedMinutes }
        : {}),
    };
  }
  const content =
    title !== undefined ||
    fields.subtitle !== undefined ||
    fields.description !== undefined ||
    fields.week !== undefined ||
    fields.objective !== undefined ||
    fields.estimatedMinutes !== undefined ||
    fields.tags !== undefined ||
    patch.manualLocked !== undefined;
  return {
    patch,
    content,
    position: fields.position !== undefined,
    title,
    metadata: next as Prisma.InputJsonObject,
  };
}

export function checkPrerequisiteWeek(source: unknown, target: unknown) {
  if (
    typeof source === 'number' &&
    typeof target === 'number' &&
    source > target
  )
    throw new BadRequestException(
      '先修课节不能排在后续课节之后。 · A prerequisite cannot be scheduled later than its dependent lesson.',
    );
}
