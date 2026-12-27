import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma.service';
import { lockGraph } from '../tree/graph-state';
import { touchStudyImpact } from '../tree/snapshots';
import { projectScope, type Tx, type Scope } from './access';
import {
  content,
  decision,
  privateDraft,
  submitted,
  receipt,
  requireTask,
  specSchema,
  sumBrief,
  validateReview,
  type DraftInput,
  type QueueInput,
  type SubmitInput,
  type ReviewInput,
} from './brief';
import { inbox, reviewHistory } from './inbox';

const stale = () =>
  new ConflictException(
    '作品已更新，请先查看最新内容。 · The project changed. Read the latest version first.',
  );
const checkOpen = (locked: boolean) => {
  if (locked)
    throw new ForbiddenException(
      '请先完成先修课节并等待开放。 · Complete the prerequisites and check lesson availability.',
    );
};

@Injectable()
export class ProjectService {
  constructor(private readonly prisma: PrismaService) {}

  private run<T>(
    user: AuthUser,
    courseId: string,
    role: 'student' | 'teacher',
    write: boolean,
    fn: (tx: Tx, s: Scope) => Promise<T>,
    requestId?: string,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        if (requestId)
          await lockGraph(tx, 'project:' + user.userId + ':' + requestId);
        const scope = await projectScope(tx, user, courseId, role, write);
        return fn(tx, scope);
      },
      {
        isolationLevel: write
          ? Prisma.TransactionIsolationLevel.ReadCommitted
          : Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }

  mine(user: AuthUser, courseId: string) {
    return this.run(
      user,
      courseId,
      'student',
      false,
      async (tx, { treeId, task, locked }) => {
        const where = { studentId: user.userId, node: { treeId } };
        const drafts = await tx.projectDraft.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
        });
        const history = await tx.projectSubmission.findMany({
          where,
          include: { review: true },
          orderBy: [{ submittedAt: 'desc' }, { version: 'desc' }],
        });
        return {
          task,
          locked,
          drafts: drafts.map(privateDraft),
          versions: history.map(submitted),
        };
      },
    );
  }

  save(user: AuthUser, courseId: string, input: DraftInput) {
    return this.run(
      user,
      courseId,
      'student',
      true,
      async (tx, { task, locked }) => {
        requireTask(task, input);
        checkOpen(locked);
        const key = {
          studentId: user.userId,
          nodeId: input.nodeId,
          taskKey: input.taskKey,
        };
        const where = { studentId_nodeId_taskKey: key };
        const before = await tx.projectDraft.findUnique({ where });
        if (before && isDeepStrictEqual(before.content, input.content))
          return privateDraft(before);
        if ((before?.revision ?? 0) !== input.revision) throw stale();
        const latest = await tx.projectSubmission.findFirst({
          where: key,
          orderBy: { version: 'desc' },
          include: { review: true },
        });
        if (latest?.review?.outcome === 'approved') throw stale();
        const data = { content: input.content, spec: task.spec };
        const saved = await tx.projectDraft.upsert({
          where,
          create: { ...key, ...data },
          update: { ...data, revision: { increment: 1 } },
        });
        return privateDraft(saved);
      },
    );
  }

  submit(user: AuthUser, courseId: string, input: SubmitInput) {
    return this.run(
      user,
      courseId,
      'student',
      true,
      async (tx, { task, locked, treeId }) => {
        const studentId = user.userId;
        const { requestId, nodeId, taskKey, revision, previousVersion } = input;
        const prior = await tx.projectSubmission.findUnique({
          where: { studentId_requestId: { studentId, requestId } },
          include: { node: { select: { treeId: true } } },
        });
        if (prior) {
          if (
            prior.node.treeId !== treeId ||
            prior.nodeId !== nodeId ||
            prior.taskKey !== taskKey ||
            prior.draftRevision !== revision ||
            prior.version !== previousVersion + 1
          )
            throw stale();
          return receipt(prior);
        }
        requireTask(task, input);
        checkOpen(locked);
        const key = { studentId, nodeId, taskKey };
        const draft = await tx.projectDraft.findUnique({
          where: { studentId_nodeId_taskKey: key },
        });
        if (!draft || draft.revision !== revision) throw stale();
        const last = await tx.projectSubmission.findFirst({
          where: key,
          orderBy: { version: 'desc' },
          include: { review: true },
        });
        if (
          (last?.version ?? 0) !== previousVersion ||
          (last && last.review?.outcome !== 'revise')
        )
          throw stale();
        if (last && isDeepStrictEqual(last.content, draft.content))
          throw new BadRequestException(
            '请先根据评语修改简报。 · Revise the brief in response to feedback before resubmitting.',
          );
        const data = content.parse(draft.content);
        sumBrief(data);
        const result = await tx.projectSubmission.create({
          data: {
            ...key,
            content: data,
            spec: task.spec,
            draftRevision: revision,
            version: previousVersion + 1,
            requestId,
          },
        });
        await touchStudyImpact(tx, [nodeId]);
        return receipt(result);
      },
      input.requestId,
    );
  }

  queue(user: AuthUser, courseId: string, query: QueueInput) {
    return this.run(user, courseId, 'teacher', false, (tx, scope) =>
      inbox(tx, scope, query),
    );
  }

  history(user: AuthUser, courseId: string, id: string) {
    return this.run(user, courseId, 'teacher', false, (tx, scope) =>
      reviewHistory(tx, scope, id),
    );
  }

  review(user: AuthUser, courseId: string, id: string, input: ReviewInput) {
    return this.run(
      user,
      courseId,
      'teacher',
      true,
      async (tx, { treeId, task }) => {
        const s = await tx.projectSubmission.findFirst({
          where: { id, node: { treeId } },
          include: { review: true },
        });
        if (!s) throw new NotFoundException();
        const reviewerId = user.userId;
        const { requestId, feedback, outcome, scores, checkedInClass } = input;
        const seen = await tx.projectReview.findUnique({
          where: { reviewerId_requestId: { reviewerId, requestId } },
        });
        if (seen) {
          if (
            seen.submissionId !== id ||
            seen.outcome !== outcome ||
            seen.feedback !== feedback ||
            seen.checkedInClass !== checkedInClass ||
            !isDeepStrictEqual(seen.scores, scores)
          )
            throw stale();
          return decision(seen);
        }
        requireTask(task, s);
        if (s.review) throw stale();
        const { studentId, nodeId, taskKey } = s;
        const member = await tx.courseStudentPermission.findUnique({
          where: {
            courseId_studentUserId: { courseId, studentUserId: studentId },
          },
          select: { id: true },
        });
        if (
          !member ||
          (await tx.projectSubmission.findFirst({
            where: { nodeId, studentId, taskKey, version: { gt: s.version } },
            select: { id: true },
          }))
        )
          throw stale();
        validateReview(input, specSchema.parse(s.spec));
        const result = await tx.projectReview.create({
          data: {
            submissionId: id,
            reviewerId,
            requestId,
            feedback,
            outcome,
            scores,
            checkedInClass,
          },
        });
        return decision(result);
      },
      input.requestId,
    );
  }
}
