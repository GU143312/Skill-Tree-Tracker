import { taskIdentity } from '../design/task';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { z } from 'zod';
import { materialSchema, type Material } from '../design/document';
import { asMetadata, canRead, lockedNode } from '../tree/graph-state';
import { touchStudyImpact } from '../tree/snapshots';

// A chart buckets many timestamps in a single course zone. Keep just the
// latest formatter so requests for other zones cannot grow a global cache.
let recent: { zone: string; formatter: Intl.DateTimeFormat } | undefined;
export function localDay(date: Date, timeZone: string) {
  if (recent?.zone !== timeZone) {
    recent = {
      zone: timeZone,
      formatter: new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }),
    };
  }
  const parts = recent.formatter.formatToParts(date);
  return ['year', 'month', 'day']
    .map((type) => parts.find((p) => p.type === type)!.value)
    .join('-');
}
export async function recordVisit(
  tx: Prisma.TransactionClient,
  userId: string,
  nodeId: string,
  timeZone: string,
) {
  const now = new Date();
  const key = { userId, nodeId, day: localDay(now, timeZone) };
  await tx.lessonDay.upsert({
    where: { userId_nodeId_day: key },
    create: { ...key, firstAt: now, lastAt: now },
    update: { lastAt: now },
  });
  return now;
}

const ratings = z
  .object({
    checked: z.array(z.boolean()).max(16),
    scores: z.array(z.number().int().min(0).max(100)).max(10),
  })
  .strict();
export const checkEdit = ratings.extend({
  revision: z.number().int().nonnegative(),
  editRevision: z.number().int().nonnegative(),
});
function matches(check: z.infer<typeof ratings>, material: Material) {
  return (
    check.checked.length === material.checks.length &&
    check.scores.length === material.rubric.length &&
    check.scores.every((v, i) => v <= material.rubric[i].points)
  );
}
export async function selfCheck(
  tx: Prisma.TransactionClient,
  user: AuthUser,
  nodeId: string,
  input?: z.infer<typeof checkEdit>,
) {
  if (user.role !== 'student') throw new ForbiddenException();
  const node = await lockedNode(tx, nodeId, user.userId);
  if (!canRead(user, node.tree)) throw new ForbiddenException();
  const parsed = materialSchema.safeParse(asMetadata(node.metadata).lesson);
  if (!parsed.success)
    throw new BadRequestException('No checklist for this lesson.');
  const material = parsed.data;
  const key = { nodeId, userId: user.userId };
  const where = { userId_nodeId: key };
  const current = await tx.lessonStudy.findUnique({
    where,
    select: { selfCheck: true, checkRevision: true },
  });
  const revision = current?.checkRevision ?? 0;
  const { signature, taskKey } = taskIdentity(material);
  const version = { userId_nodeId_taskKey: { ...key, taskKey } };
  if (!input) {
    const prior = current
      ? await tx.lessonCheckVersion.findUnique({
          where: version,
          select: { response: true },
        })
      : null;
    const saved = ratings
      .extend({ signature: z.string() })
      .safeParse(prior?.response ?? current?.selfCheck);
    const ok =
      saved.success &&
      saved.data.signature === signature &&
      matches(saved.data, material);
    return {
      revision,
      checked: ok ? saved.data.checked : material.checks.map(() => false),
      scores: ok ? saved.data.scores : material.rubric.map(() => 0),
      reset: !!current?.selfCheck && !ok,
    };
  }
  if (revision !== input.revision || node.editRevision !== input.editRevision)
    throw new ConflictException(
      'Refresh this lesson and check your saved work.',
    );
  if (!matches(input, material))
    throw new BadRequestException('Ratings must match the current rubric.');
  const { checked, scores } = input;
  const selfCheck = { checked, scores, signature };
  await tx.lessonStudy.upsert({
    where,
    create: { ...key, selfCheck, checkRevision: 1, hasVisit: false },
    update: { selfCheck, checkRevision: { increment: 1 } },
  });
  await tx.lessonCheckVersion.upsert({
    where: version,
    create: { ...key, taskKey, response: selfCheck },
    update: { response: selfCheck },
  });
  await touchStudyImpact(tx, [nodeId]);
  return { checked, scores, revision: revision + 1 };
}
