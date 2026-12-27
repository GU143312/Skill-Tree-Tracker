import {
  presentation,
  presentQuestions,
  withFeedback,
} from '../design/presentation';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AssessmentQuestion as Question, Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma.service';
import {
  assertOwner,
  requireDirectEditing,
  bumpGraph,
  canRead,
  checkRevision,
  completeNode,
  eligibleGraph,
  graphAccess,
  lockedNode,
  lockGraph,
} from '../tree/graph-state';
import { DraftGenerator } from './draft-generator';
import {
  answerChoices,
  checkChoices,
  requestSignature,
} from './quiz-integrity';
import { captureGraph, touchStudyImpact } from '../tree/snapshots';
import type {
  AssessmentAnswerResult,
  AssessmentGenerationResult,
  AssessmentQuestion,
  QuestionDifficulty,
} from './assessment.types';

type Generation = Parameters<DraftGenerator['generateQuestions']>[0] & {
  requestId?: string;
  keepMastery?: boolean;
  expectedVersion?: number;
};
type Manual = {
  hint?: string;
  explanation?: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  difficulty: QuestionDifficulty;
};
type Policy = {
  requestId?: string;
  keepMastery?: boolean;
  expectedVersion?: number;
  replace?: boolean;
};
type Locked = Awaited<ReturnType<typeof lockedNode>>;

function view(q: Question, pending = false): AssessmentQuestion {
  return {
    id: q.id,
    nodeId: q.nodeId,
    prompt: q.prompt,
    target: q.learningTarget || undefined,
    options: Array.isArray(q.options) ? q.options.map(String) : [],
    needsReview: !answerChoices.safeParse(q.options).success,
    correctOptionIndex: q.correctOptionIndex,
    hint: q.hint || undefined,
    explanation: q.explanation || undefined,
    choiceFeedback: Array.isArray(q.choiceFeedback)
      ? q.choiceFeedback.map(String)
      : undefined,
    difficulty: q.difficulty as QuestionDifficulty,
    status: q.status as AssessmentQuestion['status'],
    generationMode: q.generationMode as AssessmentQuestion['generationMode'],
    createdBy: q.createdBy,
    approvedBy: q.approvedBy ?? undefined,
    createdAt: q.createdAt.toISOString(),
    updatedAt: q.updatedAt.toISOString(),
    version: q.version,
    pending,
  };
}

export async function nextVersion(
  tx: Prisma.TransactionClient,
  node: Pick<Locked, 'id' | 'quizVersion'>,
) {
  const top = await tx.assessmentQuestion.aggregate({
    where: { nodeId: node.id },
    _max: { version: true },
  });
  const lastSelf = await tx.learningCompletion.aggregate({
    where: { nodeId: node.id },
    _max: { version: true },
  });
  return (
    Math.max(
      node.quizVersion,
      top._max.version ?? 0,
      lastSelf._max.version ?? 0,
    ) + 1
  );
}

export async function carryCompletions(
  tx: Prisma.TransactionClient,
  node: Pick<Locked, 'id' | 'quizVersion'>,
  version: number,
) {
  const completed = await tx.learningCompletion.findMany({
    where: { nodeId: node.id, version: node.quizVersion },
    select: {
      userId: true,
      reason: true,
      completedAt: true,
      carriedFrom: true,
    },
  });
  if (completed.length)
    await tx.learningCompletion.createMany({
      data: completed.map((c) => ({
        userId: c.userId,
        nodeId: node.id,
        version,
        reason: 'carry',
        carriedFrom: c.reason === 'carry' ? c.carriedFrom : c.completedAt,
      })),
      skipDuplicates: true,
    });
}

async function publish(
  tx: Prisma.TransactionClient,
  node: Locked,
  version: number,
  keep: boolean,
) {
  if (node.quizVersion !== version) {
    if (node.tree.course?.status === 'published' && node.tree.ownerUserId) {
      await captureGraph(
        tx,
        node.treeId,
        node.tree.ownerUserId,
        'before-quiz-change',
        node.tree.revision,
        true,
        node.tree.syllabus,
      );
    }
    if (keep) await carryCompletions(tx, node, version);
  }
  await tx.node.update({
    where: { id: node.id },
    data: { quizVersion: version, pendingVersion: null, keepMastery: false },
  });
  await bumpGraph(tx, node.treeId);
}

async function existingBatch(
  tx: Prisma.TransactionClient,
  nodeId: string,
  signature: string,
  batchId?: string,
): Promise<Question[]> {
  const rows = batchId
    ? await tx.assessmentQuestion.findMany({
        where: { nodeId, batchId },
        orderBy: { batchIndex: 'asc' },
      })
    : [];
  if (rows.some((q) => q.batchSignature !== signature))
    throw new ConflictException(
      'This request ID was used for different questions or settings.',
    );
  return rows;
}

function generationResult(
  node: Pick<Locked, 'id' | 'quizVersion' | 'pendingVersion'>,
  batch: Question[],
): AssessmentGenerationResult {
  const first = batch[0];
  if (!first)
    throw new ConflictException(
      '请刷新后重新生成。 · Please refresh and generate a new batch.',
    );
  const pending = first.version === node.pendingVersion;
  if (!pending && first.version !== node.quizVersion) {
    throw new ConflictException(
      '这组题已丢弃或被替换。请重新生成。 · This batch was discarded or replaced. Start a new request.',
    );
  }
  const info = first.generationInfo;
  const metadata =
    info && typeof info === 'object' && !Array.isArray(info) ? info : {};
  const questions = batch.map((q) => view(q, pending));
  return {
    nodeId: node.id,
    questions,
    generationMode: questions[0].generationMode,
    batchState: pending ? 'pending' : 'published',
    requestedCount:
      typeof metadata.requestedCount === 'number'
        ? metadata.requestedCount
        : undefined,
    actualCount: batch.length,
    warning:
      typeof metadata.warning === 'string' ? metadata.warning : undefined,
  };
}

@Injectable()
export class AssessmentService {
  private readonly generator: DraftGenerator;
  constructor(private readonly prisma: PrismaService) {
    this.generator = new DraftGenerator(prisma);
  }

  generateSkillTreeDraft(
    params: Parameters<DraftGenerator['generateSkillTreeDraft']>[0],
  ) {
    return this.generator.generateSkillTreeDraft(params);
  }

  private async nodeFor(user: AuthUser, nodeId: string, allowArchived = false) {
    const node = await this.prisma.node.findUnique({
      where: { id: nodeId },
      include: { tree: { include: graphAccess(user.userId) } },
    });
    if (!node || (!allowArchived && node.archivedAt))
      throw new NotFoundException('Node not found.');
    if (!canRead(user, node.tree)) throw new ForbiddenException();
    return node;
  }

  async generateQuestions(
    user: AuthUser,
    params: Generation,
    operation = 'generate',
  ): Promise<AssessmentGenerationResult> {
    const { nodeId, requestId } = params;
    const current = await this.nodeFor(user, nodeId);
    assertOwner(user, current.tree);
    requireDirectEditing(current.tree);
    const signature = requestSignature(operation, {
      ...params,
      keepMastery: params.keepMastery ?? false,
    });
    const batch = await existingBatch(
      this.prisma,
      nodeId,
      signature,
      requestId,
    );
    if (batch.length) {
      // A different window may have approved or discarded the batch while
      // the original response was in flight. Resolve again under the tree lock.
      return this.prisma.$transaction(async (tx) => {
        const node = await lockedNode(tx, nodeId, user.userId);
        assertOwner(user, node.tree);
        requireDirectEditing(node.tree);
        return generationResult(
          node,
          await existingBatch(tx, nodeId, signature, requestId),
        );
      });
    }
    if (current.pendingVersion !== null)
      throw new ConflictException(
        'Review or discard the pending edition first.',
      );
    checkRevision(params.expectedVersion, current.quizVersion);
    // Never hold a transaction across a provider call. No published state changes
    // until all validated questions have been staged successfully.
    const result = await this.generator.generateQuestions({
      ...params,
      createdBy: user.userId,
    });
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId, user.userId);
      assertOwner(user, node.tree);
      requireDirectEditing(node.tree);
      const replay = await existingBatch(tx, nodeId, signature, requestId);
      if (replay.length) return generationResult(node, replay);
      checkRevision(current.quizVersion, node.quizVersion);
      checkRevision(current.editRevision, node.editRevision);
      if (node.pendingVersion !== null)
        throw new ConflictException('An edition is already awaiting review.');
      const version = await nextVersion(tx, node);
      result.questions.forEach((q, i) => checkChoices(q.options, i));
      const saved = await tx.assessmentQuestion.createManyAndReturn({
        data: result.questions.map((q, batchIndex) => ({
          nodeId,
          version,
          batchId: requestId,
          batchSignature: requestId ? signature : undefined,
          batchIndex,
          generationInfo:
            batchIndex === 0
              ? {
                  requestedCount: params.count ?? 3,
                  actualCount: result.questions.length,
                  warning: result.warning ?? null,
                }
              : undefined,
          prompt: q.prompt,
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          difficulty: q.difficulty,
          status: 'draft',
          generationMode: q.generationMode,
          createdBy: user.userId,
        })),
      });
      await tx.node.update({
        where: { id: nodeId },
        data: {
          pendingVersion: version,
          keepMastery: params.keepMastery ?? false,
        },
      });
      await bumpGraph(tx, node.treeId);
      return generationResult(
        { ...node, pendingVersion: version },
        saved.sort((a, b) => a.batchIndex! - b.batchIndex!),
      );
    });
  }

  regenerateQuestions(user: AuthUser, params: Generation) {
    return this.generateQuestions(user, params, 'regenerate');
  }

  async listQuestionsForNode(user: AuthUser, nodeId: string) {
    const node = await this.nodeFor(user, nodeId);
    const teacher = user.role === 'teacher';
    const versions = [node.quizVersion];
    if (teacher && node.pendingVersion !== null)
      versions.push(node.pendingVersion);
    const rows = await this.prisma.assessmentQuestion.findMany({
      where: {
        nodeId,
        version: { in: versions },
        ...(!teacher ? { status: 'approved' } : {}),
      },
      orderBy: [
        { version: 'desc' },
        { createdAt: 'asc' },
        { batchIndex: 'asc' },
        { id: 'asc' },
      ],
      include: {
        attempts: {
          where: { userId: user.userId },
          orderBy: { isCorrect: 'desc' },
          select: { isCorrect: true },
          take: 1,
        },
      },
    });
    return presentQuestions(rows, node.quizPresentation).map((q) => {
      const dto = view(q, q.version === node.pendingVersion);
      if (teacher) return dto;
      const {
        id,
        prompt,
        options,
        difficulty,
        status,
        generationMode,
        version,
      } = dto;
      return {
        id,
        needsReview: dto.needsReview,
        target: dto.target,
        nodeId,
        prompt,
        options,
        difficulty,
        status,
        generationMode,
        version,
        hint:
          q.attempts[0]?.isCorrect === false ? q.hint || undefined : undefined,
        explanation: q.attempts[0]?.isCorrect
          ? q.explanation || undefined
          : undefined,
        choiceFeedback: q.attempts[0]?.isCorrect
          ? dto.choiceFeedback
          : undefined,
        passed: q.attempts[0]?.isCorrect === true,
        retry: q.attempts[0]?.isCorrect === false,
      };
    });
  }

  async manualBatch(
    user: AuthUser,
    nodeId: string,
    items: Manual[],
    policy: Policy,
    operation = 'batch',
  ) {
    items.forEach((q, i) => checkChoices(q.options, i));
    const signature = requestSignature(operation, {
      items,
      expectedVersion: policy.expectedVersion,
      keepMastery: policy.keepMastery ?? false,
      replace: policy.replace ?? false,
    });
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId, user.userId);
      assertOwner(user, node.tree);
      requireDirectEditing(node.tree);
      const replay = await existingBatch(
        tx,
        nodeId,
        signature,
        policy.requestId,
      );
      if (replay.length) return replay.map((q) => view(q));
      checkRevision(policy.expectedVersion, node.quizVersion);
      if (node.pendingVersion !== null)
        throw new ConflictException(
          'Review or discard the pending edition first.',
        );
      const active = { nodeId, version: node.quizVersion };
      const old = await tx.assessmentQuestion.findMany({
        where: { ...active, status: 'approved' },
        orderBy: { createdAt: 'asc' },
      });
      if (!policy.replace) old.forEach((q, i) => checkChoices(q.options, i));
      // Before first use, incremental authoring can retain question IDs. Once
      // an edition has evidence or a saved graph, keep its contents immutable.
      const immutable =
        policy.replace ||
        (await tx.learningCompletion.findFirst({ where: active })) ||
        (await tx.assessmentAttempt.findFirst({
          where: { nodeId, question: { version: node.quizVersion } },
        })) ||
        (await tx.treeSnapshot.findFirst({
          where: {
            treeId: node.treeId,
            data: {
              path: ['nodes'],
              array_contains: [{ id: node.id, quizVersion: node.quizVersion }],
            },
          },
          select: { id: true },
        }));
      const version = immutable
        ? await nextVersion(tx, node)
        : node.quizVersion;
      if (immutable && !policy.replace && old.length) {
        await tx.assessmentQuestion.createMany({
          data: old.map((q) => ({
            nodeId,
            itemKey: q.itemKey,
            version,
            prompt: q.prompt,
            hint: q.hint,
            explanation: q.explanation,
            learningTarget: q.learningTarget,
            choiceFeedback: Array.isArray(q.choiceFeedback)
              ? q.choiceFeedback
              : undefined,
            options: q.options as Prisma.InputJsonArray,
            correctOptionIndex: q.correctOptionIndex,
            difficulty: q.difficulty,
            status: q.status,
            generationMode: q.generationMode,
            createdBy: q.createdBy,
            approvedBy: q.approvedBy,
          })),
        });
      }
      const saved = await tx.assessmentQuestion.createManyAndReturn({
        data: items.map((q, batchIndex) => ({
          ...q,
          nodeId,
          version,
          batchId: policy.requestId,
          batchSignature: policy.requestId ? signature : undefined,
          batchIndex,
          createdBy: user.userId,
          approvedBy: user.userId,
          generationMode: 'manual',
          status: 'approved',
        })),
      });
      await publish(tx, node, version, policy.keepMastery ?? false);
      return saved
        .sort((a, b) => a.batchIndex! - b.batchIndex!)
        .map((q) => view(q));
    });
  }

  async reviseQuestion(
    user: AuthUser,
    nodeId: string,
    questionId: string,
    input: Manual & { expectedUpdatedAt: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId, user.userId);
      assertOwner(user, node.tree);
      requireDirectEditing(node.tree);
      const q = await tx.assessmentQuestion.findFirst({
        where: { id: questionId, nodeId },
      });
      if (!q) throw new NotFoundException('Question not found.');
      if (node.pendingVersion !== q.version || q.status !== 'draft')
        throw new ConflictException(
          'Only a pending, unreviewed draft can be edited.',
        );
      if (q.updatedAt.toISOString() !== input.expectedUpdatedAt)
        throw new ConflictException(
          'The draft changed. Refresh before saving.',
        );
      const saved = await tx.assessmentQuestion.update({
        where: { id: q.id },
        data: {
          prompt: input.prompt,
          options: input.options,
          correctOptionIndex: input.correctOptionIndex,
          difficulty: input.difficulty,
          hint: input.hint || null,
          explanation: input.explanation || null,
          updatedAt: new Date(Math.max(Date.now(), q.updatedAt.getTime() + 1)),
        },
      });
      await bumpGraph(tx, node.treeId);
      return view(saved, true);
    });
  }

  async approveQuestion(
    user: AuthUser,
    nodeId: string,
    questionId: string,
    expectedUpdatedAt?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId, user.userId);
      assertOwner(user, node.tree);
      requireDirectEditing(node.tree);
      const q = await tx.assessmentQuestion.findFirst({
        where: { id: questionId, nodeId },
      });
      if (!q) throw new NotFoundException('Question not found.');
      if (q.status === 'approved')
        return view(q, q.version === node.pendingVersion);
      if (q.version !== node.pendingVersion)
        throw new ConflictException('This draft is no longer active.');
      if (expectedUpdatedAt && q.updatedAt.toISOString() !== expectedUpdatedAt)
        throw new ConflictException(
          'The draft changed. Review the new content before approving.',
        );
      checkChoices(q.options);
      const approved = await tx.assessmentQuestion.update({
        where: { id: q.id },
        data: { status: 'approved', approvedBy: user.userId },
      });
      const remaining = await tx.assessmentQuestion.count({
        where: { nodeId, version: q.version, status: 'draft' },
      });
      if (remaining === 0) {
        const edition = await tx.assessmentQuestion.findMany({
          where: { nodeId, version: q.version },
          select: { options: true },
        });
        edition.forEach((item, i) => checkChoices(item.options, i));
        await publish(tx, node, q.version, node.keepMastery);
      } else await bumpGraph(tx, node.treeId);
      return view(approved, remaining > 0);
    });
  }

  async discard(user: AuthUser, nodeId: string, version: number) {
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId, user.userId);
      assertOwner(user, node.tree);
      requireDirectEditing(node.tree);
      if (node.pendingVersion !== version)
        throw new ConflictException('Draft changed. Refresh to continue.');
      await tx.node.update({
        where: { id: node.id },
        data: { pendingVersion: null, keepMastery: false },
      });
      await bumpGraph(tx, node.treeId);
      return { discarded: version };
    });
  }

  async history(user: AuthUser, nodeId: string) {
    const node = await this.nodeFor(user, nodeId, true);
    assertOwner(user, node.tree);
    const rows = await this.prisma.assessmentQuestion.findMany({
      where: { nodeId },
      orderBy: [{ version: 'desc' }, { createdAt: 'asc' }],
      include: { _count: { select: { attempts: true } } },
    });
    return presentQuestions(rows, node.quizPresentation).map((q) => ({
      ...view(q, q.version === node.pendingVersion),
      active: q.version === node.quizVersion,
      attempts: q._count.attempts,
    }));
  }

  async evaluateAnswer(
    user: AuthUser,
    params: {
      nodeId: string;
      questionId: string;
      selectedOptionIndex: number;
      requestId?: string;
    },
    practice = false,
  ): Promise<AssessmentAnswerResult> {
    const { nodeId, questionId, selectedOptionIndex } = params;
    const requestId =
      !practice && user.role === 'student' ? params.requestId : undefined;
    return this.prisma.$transaction(async (tx) => {
      if (requestId)
        await lockGraph(tx, 'answer:' + user.userId + ':' + requestId);
      const node = await lockedNode(tx, nodeId, user.userId);
      if (!canRead(user, node.tree)) throw new ForbiddenException();
      if (requestId) {
        const prior = await tx.assessmentAttempt.findUnique({
          where: { userId_requestId: { userId: user.userId, requestId } },
          select: {
            nodeId: true,
            questionId: true,
            selectedOptionIndex: true,
            receipt: true,
          },
        });
        if (prior) {
          if (
            prior.nodeId !== nodeId ||
            prior.questionId !== questionId ||
            prior.selectedOptionIndex !== selectedOptionIndex ||
            !prior.receipt
          )
            throw new ConflictException(
              '此提交编号已用于其他答案。 · This submission ID belongs to a different answer.',
            );
          return prior.receipt as unknown as AssessmentAnswerResult;
        }
      }
      const record = await tx.assessmentQuestion.findFirst({
        where: { id: questionId, nodeId },
      });
      if (!record) throw new NotFoundException('Question not found.');
      const question = withFeedback(
        record,
        presentation(node.quizPresentation),
      );
      if (
        question.status !== 'approved' ||
        question.version !== node.quizVersion
      )
        throw new BadRequestException(
          'Only approved questions from the current edition can be answered.',
        );
      const isCorrect = question.correctOptionIndex === selectedOptionIndex;
      const result: AssessmentAnswerResult = {
        isCorrect,
        hint: !isCorrect && question.hint ? question.hint : undefined,
        explanation:
          isCorrect && question.explanation ? question.explanation : undefined,
        choiceFeedback:
          isCorrect && Array.isArray(question.choiceFeedback)
            ? question.choiceFeedback.map(String)
            : undefined,
        ...(user.role === 'teacher'
          ? { correctOptionIndex: question.correctOptionIndex }
          : {}),
        unlockedNodeIds: [],
        nodeStatus: 'available',
        nextAction: 'retry',
        scaffoldQuestions: [],
        attemptId: null,
      };
      if (user.role === 'teacher') return { ...result, preview: true };
      checkChoices(question.options);
      if (practice) {
        const completed = await tx.learningCompletion.findUnique({
          where: {
            userId_nodeId_version: {
              nodeId,
              userId: user.userId,
              version: node.quizVersion,
            },
          },
          select: { userId: true },
        });
        if (!completed)
          await eligibleGraph(tx, node.treeId, nodeId, user.userId);
        if (
          !completed &&
          !(await tx.assessmentAttempt.findFirst({
            where: { questionId, userId: user.userId, isCorrect: true },
            select: { id: true },
          }))
        )
          throw new BadRequestException(
            'Pass this question before practising.',
          );
        return {
          ...result,
          practice: true,
          nodeStatus: completed ? 'mastered' : 'available',
        };
      }
      const before = await eligibleGraph(tx, node.treeId, nodeId, user.userId);
      if (
        await tx.assessmentAttempt.findFirst({
          where: { questionId, userId: user.userId, isCorrect: true },
          select: { id: true },
        })
      )
        throw new BadRequestException('This question is already passed.');
      const attempt = await tx.assessmentAttempt.create({
        data: {
          nodeId,
          questionId,
          userId: user.userId,
          selectedOptionIndex,
          requestId,
          isCorrect,
          status: isCorrect ? 'passed' : 'failed',
        },
      });
      result.attemptId = attempt.id;
      await touchStudyImpact(tx, [nodeId]);
      if (isCorrect) {
        const passed = await tx.assessmentAttempt.findMany({
          where: {
            nodeId,
            userId: user.userId,
            isCorrect: true,
            question: { status: 'approved', version: node.quizVersion },
          },
          distinct: ['questionId'],
          select: { questionId: true },
        });
        if (passed.length === before.current.questionCount) {
          result.unlockedNodeIds = await completeNode(
            tx,
            user.userId,
            nodeId,
            node.quizVersion,
            'assessment',
            before,
          );
          result.nextAction = 'unlock';
          result.nodeStatus = 'mastered';
        }
      }
      // Store exactly what the learner received. Replaying the request must
      // not re-grade, unlock again or change any study/impact timestamps.
      if (requestId)
        await tx.assessmentAttempt.update({
          where: { id: attempt.id },
          data: { receipt: result as unknown as Prisma.InputJsonObject },
        });
      return result;
    });
  }
}
