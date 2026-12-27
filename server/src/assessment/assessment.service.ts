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
  bumpGraph,
  canRead,
  checkRevision,
  completeNode,
  eligibleGraph,
  lockedNode,
} from '../tree/graph-state';
import { DraftGenerator } from './draft-generator';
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
    options: Array.isArray(q.options) ? q.options.map(String) : [],
    correctOptionIndex: q.correctOptionIndex,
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

async function nextVersion(tx: Prisma.TransactionClient, node: Locked) {
  const top = await tx.assessmentQuestion.aggregate({
    where: { nodeId: node.id },
    _max: { version: true },
  });
  return Math.max(node.quizVersion, top._max.version ?? 0) + 1;
}

async function publish(
  tx: Prisma.TransactionClient,
  node: Locked,
  version: number,
  keep: boolean,
) {
  if (keep && node.quizVersion !== version) {
    const completed = await tx.learningCompletion.findMany({
      where: { nodeId: node.id, version: node.quizVersion },
      select: { userId: true },
    });
    if (completed.length)
      await tx.learningCompletion.createMany({
        data: completed.map((c) => ({
          userId: c.userId,
          nodeId: node.id,
          version,
          reason: 'carry',
        })),
        skipDuplicates: true,
      });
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
  batchId?: string,
): Promise<Question[]> {
  return batchId
    ? tx.assessmentQuestion.findMany({
        where: { nodeId, batchId },
        orderBy: { batchIndex: 'asc' },
      })
    : [];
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
      include: { tree: { include: { course: { select: { status: true } } } } },
    });
    if (!node || (!allowArchived && node.archivedAt))
      throw new NotFoundException('Node not found.');
    if (!canRead(user, node.tree)) throw new ForbiddenException();
    return node;
  }

  async generateQuestions(
    user: AuthUser,
    params: Generation,
  ): Promise<AssessmentGenerationResult> {
    const { nodeId, requestId } = params;
    const current = await this.nodeFor(user, nodeId);
    assertOwner(user, current.tree);
    const batch = await existingBatch(this.prisma, nodeId, requestId);
    if (batch.length) {
      const questions = batch.map((q) =>
        view(q, q.version === current.pendingVersion),
      );
      return { nodeId, questions, generationMode: questions[0].generationMode };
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
      const node = await lockedNode(tx, nodeId);
      assertOwner(user, node.tree);
      const replay = await existingBatch(tx, nodeId, requestId);
      if (replay.length)
        return {
          ...result,
          questions: replay.map((q) =>
            view(q, q.version === node.pendingVersion),
          ),
        };
      checkRevision(current.quizVersion, node.quizVersion);
      checkRevision(current.editRevision, node.editRevision);
      if (node.pendingVersion !== null)
        throw new ConflictException('An edition is already awaiting review.');
      const version = await nextVersion(tx, node);
      const saved = await tx.assessmentQuestion.createManyAndReturn({
        data: result.questions.map((q, batchIndex) => ({
          nodeId,
          version,
          batchId: requestId,
          batchIndex,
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
      return {
        ...result,
        questions: saved
          .sort((a, b) => a.batchIndex! - b.batchIndex!)
          .map((q) => view(q, true)),
      };
    });
  }

  regenerateQuestions(user: AuthUser, params: Generation) {
    return this.generateQuestions(user, params);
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
          where: { userId: user.userId, isCorrect: true },
          select: { id: true },
          take: 1,
        },
      },
    });
    return rows.map((q) => {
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
        nodeId,
        prompt,
        options,
        difficulty,
        status,
        generationMode,
        version,
        passed: q.attempts.length > 0,
      };
    });
  }

  async manualBatch(
    user: AuthUser,
    nodeId: string,
    items: Manual[],
    policy: Policy,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId);
      assertOwner(user, node.tree);
      const replay = await existingBatch(tx, nodeId, policy.requestId);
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
            version,
            prompt: q.prompt,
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

  async approveQuestion(user: AuthUser, nodeId: string, questionId: string) {
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId);
      assertOwner(user, node.tree);
      const q = await tx.assessmentQuestion.findFirst({
        where: { id: questionId, nodeId },
      });
      if (!q) throw new NotFoundException('Question not found.');
      if (q.status === 'approved')
        return view(q, q.version === node.pendingVersion);
      if (q.version !== node.pendingVersion)
        throw new ConflictException('This draft is no longer active.');
      const approved = await tx.assessmentQuestion.update({
        where: { id: q.id },
        data: { status: 'approved', approvedBy: user.userId },
      });
      const remaining = await tx.assessmentQuestion.count({
        where: { nodeId, version: q.version, status: 'draft' },
      });
      if (remaining === 0) await publish(tx, node, q.version, node.keepMastery);
      else await bumpGraph(tx, node.treeId);
      return view(approved, remaining > 0);
    });
  }

  async discard(user: AuthUser, nodeId: string, version: number) {
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId);
      assertOwner(user, node.tree);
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
    return rows.map((q) => ({
      ...view(q, q.version === node.pendingVersion),
      active: q.version === node.quizVersion,
      attempts: q._count.attempts,
    }));
  }

  async evaluateAnswer(
    user: AuthUser,
    params: { nodeId: string; questionId: string; selectedOptionIndex: number },
  ): Promise<AssessmentAnswerResult> {
    const { nodeId, questionId, selectedOptionIndex } = params;
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId);
      if (!canRead(user, node.tree)) throw new ForbiddenException();
      const question = await tx.assessmentQuestion.findFirst({
        where: { id: questionId, nodeId },
      });
      if (!question) throw new NotFoundException('Question not found.');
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
          isCorrect,
          status: isCorrect ? 'passed' : 'failed',
        },
      });
      result.attemptId = attempt.id;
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
      return result;
    });
  }
}
