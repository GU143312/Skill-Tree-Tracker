import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { CourseService } from '../courses/course.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma.service';
import { computeMetrics, type Observation } from './metrics';

const checkpoint = z.object({
  nodes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      quizVersion: z.number().int(),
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
  ) {
    const course = await this.courses.getOwnedCourseOrThrow(user, courseId);
    const treeId = course.officialTreeId;
    return this.prisma.$transaction(
      async (tx) => {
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
            groupId: true,
            canEditOfficialTree: true,
            student: { select: { displayName: true, email: true } },
          },
        });
        const roster = members.map(({ student, ...row }) => ({
          ...row,
          ...student,
        }));
        const snapshot = snapshotId
          ? await tx.treeSnapshot.findFirst({
              where: { treeId, id: snapshotId },
              select: { data: true },
            })
          : null;
        if (snapshotId && !snapshot)
          throw new NotFoundException(
            'Saved version not found in this course.',
          );
        const lessons = snapshot
          ? checkpoint.parse(snapshot.data).nodes
          : await tx.node.findMany({
              where: { treeId, archivedAt: null },
              select: { id: true, title: true, quizVersion: true },
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            });
        const edition = new Map(lessons.map((n) => [n.id, n.quizVersion]));
        const nodeId = { in: [...edition.keys()] };
        const rows = await tx.assessmentQuestion.findMany({
          where: { nodeId, status: 'approved', node: { treeId } },
          select: {
            id: true,
            nodeId: true,
            version: true,
            prompt: true,
            options: true,
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        const questions = rows
          .filter((q) => q.version === edition.get(q.nodeId))
          .map((q) => ({
            ...q,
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
          groups,
          versions,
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
