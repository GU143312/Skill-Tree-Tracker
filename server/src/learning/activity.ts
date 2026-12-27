import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { canRead, graphAccess } from '../tree/graph-state';
import { localDay } from './tracking';

export type ActivityAttempt = {
  nodeId: string;
  title: string;
  questionId: string;
  prompt: string;
  version: number;
  isCorrect: boolean;
  first: boolean;
  selectedOptionIndex: number;
  createdAt: Date;
  current: boolean;
};
type Place = { nodeId: string; title: string; current: boolean };
type Visit = Place & { firstAt: Date; lastAt: Date };
type Finish = Place & { completedAt: Date };
export function dayKeys(now: Date, zone: string, length: number) {
  const today = Date.parse(localDay(now, zone) + 'T00:00:00Z');
  return Array.from({ length }, (_, i) =>
    new Date(today - (length - 1 - i) * 86400000).toISOString().slice(0, 10),
  );
}
export function activityDays(
  now: Date,
  zone: string,
  length: number,
  trackingSince: Date,
  visits: Visit[],
  tries: ActivityAttempt[],
  completions: Finish[],
) {
  const keys = dayKeys(now, zone, length);
  const known = localDay(trackingSince, zone);
  const dates = new Map(
    keys.map((date) => [
      date,
      {
        date,
        today: date === keys.at(-1),
        coverage:
          date < known ? 'unknown' : date === known ? 'partial' : 'full',
        visits: new Map<string, Place>(),
        self: new Map<string, Place>(),
        attempts: [] as ActivityAttempt[],
      },
    ]),
  );
  function day(at: Date) {
    return at > now ? undefined : dates.get(localDay(at, zone));
  }
  // Re-bucket the two actual instants when an instructor changes time zone.
  // A first/last pair represents at most one hit per lesson on each local day.
  for (const { firstAt, lastAt, ...n } of visits) {
    day(firstAt)?.visits.set(n.nodeId, n);
    day(lastAt)?.visits.set(n.nodeId, n);
  }
  for (const event of tries) day(event.createdAt)?.attempts.push(event);
  for (const { completedAt, ...n } of completions)
    day(completedAt)?.self.set(n.nodeId, n);
  return [...dates.values()].map(({ visits, self, attempts, ...info }) => ({
    ...info,
    visits: [...visits.values()],
    self: [...self.values()],
    attempts,
    active:
      visits.size || self.size || attempts.length
        ? true
        : info.coverage === 'full'
          ? false
          : null,
    submissions: attempts.length,
    firstTotal: attempts.filter((t) => t.first).length,
    firstCorrect: attempts.filter((t) => t.first && t.isCorrect).length,
  }));
}
export async function activity(
  tx: Prisma.TransactionClient,
  user: AuthUser,
  treeId: string,
  length: number,
) {
  if (length !== 7 && length !== 28)
    throw new BadRequestException('Choose 7 or 28 days.');
  const tree = await tx.tree.findUnique({
    where: { id: treeId },
    include: graphAccess(user.userId),
  });
  if (!tree) throw new NotFoundException('Tree unavailable.');
  if (user.role !== 'student' || !canRead(user, tree))
    throw new ForbiddenException();
  const timeZone = tree.course?.timeZone ?? 'Asia/Shanghai';
  const now = new Date(),
    trackingSince = tree.course?.trackingSince ?? tree.createdAt;
  const from = dayKeys(now, timeZone, length)[0];
  // Fetch a one-day margin for all IANA offsets. Filter by local date in one
  // place, so midnight and 23/25-hour days share the same half-open rule.
  const earliest = new Date(Date.parse(from + 'T00:00:00Z') - 86400000);
  const userId = user.userId;
  const rows = await tx.lessonDay.findMany({
    where: { userId, node: { treeId }, lastAt: { gte: earliest } },
    select: {
      nodeId: true,
      firstAt: true,
      lastAt: true,
      node: { select: { title: true, archivedAt: true } },
    },
    orderBy: { firstAt: 'asc' },
  });
  const visits = rows.map(({ node, ...v }) => ({
    ...v,
    title: node.title,
    current: !node.archivedAt,
  }));
  const finished = await tx.learningCompletion.findMany({
    where: {
      userId,
      node: { treeId },
      reason: 'self',
      completedAt: { gte: earliest, lte: now },
    },
    select: {
      nodeId: true,
      version: true,
      completedAt: true,
      node: { select: { title: true, archivedAt: true, quizVersion: true } },
    },
    orderBy: { completedAt: 'asc' },
  });
  const self = finished.map(({ node, version, ...v }) => ({
    ...v,
    title: node.title,
    current: !node.archivedAt && version === node.quizVersion,
  }));
  // Rank the learner's complete question history before limiting dates. An
  // older first attempt must never be reassigned to the beginning of the chart.
  const attempts = await tx.$queryRaw<ActivityAttempt[]>`
   WITH ranked AS (
    SELECT a.id,a."nodeId",a."questionId",a."createdAt",a."selectedOptionIndex",a."isCorrect",
     q.prompt,q.version,n.title,(n."archivedAt" IS NULL AND q.version=n."quizVersion") AS current,
     ROW_NUMBER() OVER(PARTITION BY a."questionId" ORDER BY a."createdAt",a.id)=1 AS first
    FROM "AssessmentAttempt" a
    JOIN "Node" n ON n.id=a."nodeId" AND n."treeId"=${treeId}
    JOIN "AssessmentQuestion" q ON a."questionId"=q.id AND q."nodeId"=n.id
    WHERE a."userId"=${userId}
   )
   SELECT "nodeId","questionId","createdAt","selectedOptionIndex","isCorrect",prompt,version,title,current,first
   FROM ranked WHERE "createdAt">=${earliest} AND "createdAt"<=${now} ORDER BY "createdAt",id`;
  const days = activityDays(
    now,
    timeZone,
    length,
    trackingSince,
    visits,
    attempts,
    self,
  );
  return {
    treeId,
    timeZone,
    treeType: tree.treeType,
    generatedAt: now,
    trackingSince,
    days,
    activeDays: days.filter((d) => d.active === true).length,
  };
}
