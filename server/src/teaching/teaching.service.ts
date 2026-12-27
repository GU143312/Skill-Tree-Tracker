import { presentation, withFeedback } from '../design/presentation';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { CourseService } from '../courses/course.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma.service';
import { learnerCode } from '../courses/learner-code';
import { computeMetrics, type Observation } from './metrics';
import { asMetadata } from '../tree/graph-state';

const checkpoint = z.object({
  edges: z
    .array(z.object({ sourceNodeId: z.string(), targetNodeId: z.string() }))
    .default([]),
  nodes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      quizVersion: z.number().int(),
      quizPresentation: z.unknown().optional(),
      metadata: z.record(z.string(), z.unknown()).nullable().optional(),
    }),
  ),
});

@Injectable()
export class TeachingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courses: CourseService,
  ) {}

  async report(
    user: AuthUser,
    courseId: string,
    groupId?: string,
    snapshotId?: string,
    weekFilter?: string,
  ) {
    const week =
      weekFilter === 'unscheduled'
        ? null
        : weekFilter
          ? Number(weekFilter)
          : undefined;
    if (week != null && (!Number.isInteger(week) || week < 1 || week > 52))
      throw new BadRequestException('Select a valid teaching week.');
    return this.prisma.$transaction(
      async (tx) => {
        const course = await this.courses.getOwnedCourseOrThrow(
          user,
          courseId,
          tx,
        );
        const treeId = course.officialTreeId;
        const groups = await tx.courseGroup.findMany({
          where: { courseId },
          select: {
            id: true,
            name: true,
            targetDate: true,
            _count: { select: { members: true } },
          },
          orderBy: { name: 'asc' },
        });
        if (
          groupId &&
          groupId !== 'ungrouped' &&
          !groups.some((g) => g.id === groupId)
        )
          throw new NotFoundException('Class not found in this course.');
        const versions = await tx.treeSnapshot.findMany({
          where: { treeId },
          select: { id: true, name: true, createdAt: true, revision: true },
          orderBy: { createdAt: 'desc' },
        });
        const members = await tx.courseStudentPermission.findMany({
          where: { courseId, student: { role: 'student' } },
          orderBy: { student: { displayName: 'asc' } },
          select: {
            studentUserId: true,
            rosterName: true,
            groupId: true,
            canEditOfficialTree: true,
            student: { select: { displayName: true, email: true } },
          },
        });
        const roster = members.map(({ student, ...row }) => ({
          ...row,
          ...student,
          displayName: row.rosterName ?? student.displayName,
          code: learnerCode(courseId, row.studentUserId),
        }));
        // Editions used before automatic checkpoints may have no surviving graph.
        // Offer their exact scored lesson as a report, never as a restorable course.
        const standalone = await tx.$queryRaw<
          { id: string; title: string; quizVersion: number }[]
        >`
         WITH used AS (
           SELECT n.id,n.title,q.version AS "quizVersion" FROM "Node" n
           JOIN "AssessmentQuestion" q ON q."nodeId"=n.id
           WHERE n."treeId"=${treeId} AND (n."archivedAt" IS NOT NULL OR n."quizVersion"<>q.version)
             AND EXISTS (SELECT 1 FROM "AssessmentAttempt" a WHERE a."questionId"=q.id)
           UNION
           SELECT n.id,n.title,c.version FROM "Node" n JOIN "LearningCompletion" c ON c."nodeId"=n.id
           WHERE n."treeId"=${treeId} AND (n."archivedAt" IS NOT NULL OR n."quizVersion"<>c.version)
         ), recorded AS (
           SELECT e->>'id' AS lesson, e->>'quizVersion' AS edition FROM "TreeSnapshot" s,
           LATERAL jsonb_array_elements(s.data->'nodes') e WHERE s."treeId"=${treeId}
         )
         SELECT * FROM used u WHERE NOT EXISTS (
           SELECT 1 FROM recorded r WHERE r.lesson=u.id AND r.edition=u."quizVersion"::text
         ) ORDER BY title,id,"quizVersion" DESC`;
        const singleId = (q: (typeof standalone)[number]) =>
          'lesson:' + q.id + ':' + q.quizVersion;
        const single = standalone.find((q) => singleId(q) === snapshotId);
        const snapshot =
          snapshotId && !single
            ? await tx.treeSnapshot.findFirst({
                where: { treeId, id: snapshotId },
                select: { data: true },
              })
            : null;
        if (snapshotId && !snapshot && !single)
          throw new NotFoundException(
            'Saved version not found in this course.',
          );
        const saved = snapshot ? checkpoint.parse(snapshot.data) : null;
        const raw: {
          id: string;
          title: string;
          quizVersion: number;
          metadata?: unknown;
          quizPresentation?: unknown;
        }[] = single
          ? [single]
          : saved
            ? saved.nodes
            : await tx.node.findMany({
                where: { treeId, archivedAt: null },
                select: {
                  id: true,
                  title: true,
                  quizVersion: true,
                  quizPresentation: true,
                  metadata: true,
                  manualLocked: true,
                },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              });
        const links = single
          ? []
          : saved
            ? saved.edges
            : await tx.edge.findMany({
                where: { treeId },
                select: { sourceNodeId: true, targetNodeId: true },
              });
        const titles = new Map(raw.map((n) => [n.id, n.title]));
        const parents = new Map<string, { id: string; title: string }[]>();
        for (const e of links) {
          const items = parents.get(e.targetNodeId) ?? [];
          items.push({
            id: e.sourceNodeId,
            title: titles.get(e.sourceNodeId) ?? '—',
          });
          parents.set(e.targetNodeId, items);
        }
        const lessons = raw
          .map(({ id, title, quizVersion, metadata }) => {
            const meta = asMetadata(metadata as Prisma.JsonValue);
            const lesson = asMetadata(meta.lesson ?? null);
            return {
              id,
              title,
              quizVersion,
              key: typeof lesson.key === 'string' ? lesson.key : 'legacy.' + id,
              week: typeof meta.week === 'number' ? meta.week : null,
              description:
                typeof meta.description === 'string' ? meta.description : '',
              order:
                typeof meta.lessonOrder === 'number'
                  ? meta.lessonOrder
                  : Number.MAX_SAFE_INTEGER,
              requires: parents.get(id) ?? [],
            };
          })
          .sort((a, b) => a.order - b.order);
        const weeks = [...new Set(lessons.map((l) => l.week))].sort(
          (a, b) => (a ?? 99) - (b ?? 99),
        );
        if (week !== undefined && !weeks.includes(week))
          throw new NotFoundException('Week not found in this edition.');
        const edition = new Map(lessons.map((n) => [n.id, n.quizVersion]));
        const nodeId = { in: [...edition.keys()] };
        const rows = await tx.assessmentQuestion.findMany({
          where: { nodeId, status: 'approved', node: { treeId } },
          select: {
            id: true,
            nodeId: true,
            itemKey: true,
            version: true,
            prompt: true,
            options: true,
            choiceFeedback: true,
            learningTarget: true,
            correctOptionIndex: true,
          },
          orderBy: [{ createdAt: 'asc' }, { batchIndex: 'asc' }, { id: 'asc' }],
        });
        const displays = new Map(
          raw.map((n) => [n.id, presentation(n.quizPresentation)]),
        );
        const questions = rows
          .filter((q) => q.version === edition.get(q.nodeId))
          .map((q) => withFeedback(q, displays.get(q.nodeId) ?? null))
          .map(({ choiceFeedback, learningTarget, ...q }) => ({
            ...q,
            target: learningTarget ?? '',
            feedback: Array.isArray(choiceFeedback)
              ? choiceFeedback.map(String)
              : [],
            options: Array.isArray(q.options) ? q.options.map(String) : [],
          }));
        const completions = await tx.learningCompletion.findMany({
          where: { nodeId, node: { treeId }, user: { role: 'student' } },
          select: {
            userId: true,
            user: { select: { displayName: true } },
            nodeId: true,
            version: true,
            completedAt: true,
            reason: true,
            carriedFrom: true,
          },
        });
        // Select the first attempt deterministically. Later retries count as attempts
        // but cannot increase first-try accuracy. Never read a learner's private notes.
        const grades = questions.length
          ? await tx.$queryRaw<Observation[]>`
       WITH ranked AS (
         SELECT a.*,u.name AS "displayName",
           ROW_NUMBER() OVER(PARTITION BY a."questionId",a."userId" ORDER BY a."createdAt",a.id) AS rank
         FROM "AssessmentAttempt" a
         JOIN "User" u ON a."userId"=u.id AND u.role='student'
         JOIN "AssessmentQuestion" q ON q.id=a."questionId" AND q."nodeId"=a."nodeId"
         WHERE a."questionId" IN (${Prisma.join(questions.map((q) => q.id))})
       )
       SELECT "userId","nodeId","questionId","displayName",
         COUNT(*)::integer AS tries,
         BOOL_OR("isCorrect") FILTER(WHERE rank=1) AS "firstCorrect",
         MIN("selectedOptionIndex") FILTER(WHERE rank=1) AS "firstChoice",
         BOOL_OR("isCorrect") AS passed,MAX("createdAt") AS "lastAt"
       FROM ranked
       GROUP BY "userId","nodeId","questionId","displayName"
     `
          : [];
        return {
          generatedAt: new Date(),
          courseTitle: course.title,
          courseRevision: snapshotId
            ? (versions.find((v) => v.id === snapshotId)?.revision ?? null)
            : course.officialTree.revision,
          rosterBasis: 'current' as const,
          timeZone: course.timeZone,
          weeks,
          week: weekFilter ?? '',
          groups,
          versions,
          standalone: standalone.map((q) => ({
            id: singleId(q),
            title: q.title,
            quizVersion: q.quizVersion,
          })),
          roster,
          groupId: groupId ?? null,
          snapshotId: snapshotId ?? null,
          ...computeMetrics(
            lessons,
            questions,
            roster,
            grades,
            completions.map(({ user, ...c }) => ({ ...c, ...user })),
            groupId,
            week,
            courseId,
          ),
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 15000,
      },
    );
  }
}
