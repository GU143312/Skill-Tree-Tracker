import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AssessmentQuestion as AssessmentQuestionModel,
  Prisma,
  SkillTreeDraft as SkillTreeDraftModel,
} from '@prisma/client';
import { PrismaService } from '../prisma.service';
import {
  assessmentGenerationPayloadSchema,
  geminiAssessmentResponseJsonSchema,
  geminiSkillTreeResponseJsonSchema,
  skillTreeDraftPayloadSchema,
} from './assessment.schema';
import {
  buildNodeAssessmentSystemPrompt,
  buildNodeAssessmentUserPrompt,
  buildSkillTreeSystemPrompt,
  buildSkillTreeUserPrompt,
} from './prompts';
import type {
  AssessmentAnswerResult,
  AssessmentGenerationMode,
  AssessmentGenerationResult,
  AssessmentLanguage,
  AssessmentQuestion,
  QuestionDifficulty,
  QuestionStatus,
  SkillTreeDifficulty,
  SkillTreeDraft,
  SkillTreeDraftEdge,
  SkillTreeDraftNode,
  SkillTreeGenerationMode,
  SkillTreeNodeStatus,
} from './assessment.types';

function generateId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
}

type NodeContext = {
  title: string;
  description?: string;
  tags?: string[];
};

type GeminiQuestionPayload = {
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  difficulty: QuestionDifficulty;
};

type GeminiGenerateContentResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  promptFeedback?: {
    blockReason?: string;
    blockReasonMessage?: string;
  };
};

type GeminiSkillTreePayload = {
  topic: string;
  difficulty: SkillTreeDifficulty;
  durationWeeks: number;
  nodes: SkillTreeDraftNode[];
  edges: SkillTreeDraftEdge[];
};

type ClaudeMessageResponse = {
  content?: Array<{
    type?: string;
    text?: string;
  }>;
  error?: {
    type?: string;
    message?: string;
  };
};

type AIProvider = 'claude' | 'gemini';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function normalizeAnthropicBaseUrl(raw?: string): string {
  const fallback = 'https://api.anthropic.com';
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;

  const withoutTrailingSlash = trimmed.replace(/\/+$/, '');
  // Accept both ".../v1" and root host forms from env and normalize to host root.
  return withoutTrailingSlash.replace(/\/v1$/i, '') || fallback;
}

function toJsonArray(value: unknown): Prisma.JsonArray {
  return value as Prisma.JsonArray;
}

function parseSkillTreeNodes(value: unknown): SkillTreeDraftNode[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item)) return [];
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const description =
      typeof item.description === 'string' ? item.description.trim() : '';
    if (!id || !title || !description) return [];
    return [{ id, title, description }];
  });
}

function parseSkillTreeEdges(value: unknown): SkillTreeDraftEdge[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item)) return [];
    const sourceId =
      typeof item.sourceId === 'string' ? item.sourceId.trim() : '';
    const targetId =
      typeof item.targetId === 'string' ? item.targetId.trim() : '';
    if (!sourceId || !targetId) return [];
    return [{ sourceId, targetId }];
  });
}

function mapQuestionModel(record: AssessmentQuestionModel): AssessmentQuestion {
  return {
    id: record.id,
    nodeId: record.nodeId,
    prompt: record.prompt,
    options: parseStringArray(record.options),
    correctOptionIndex: record.correctOptionIndex,
    difficulty: record.difficulty as QuestionDifficulty,
    status: record.status as QuestionStatus,
    createdBy: record.createdBy,
    approvedBy: record.approvedBy ?? undefined,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    generationMode: record.generationMode as AssessmentGenerationMode,
  };
}

function mapDraftModel(record: SkillTreeDraftModel): SkillTreeDraft {
  return {
    id: record.id,
    topic: record.topic,
    difficulty: record.difficulty as SkillTreeDifficulty,
    durationWeeks: record.durationWeeks,
    createdBy: record.createdBy,
    nodes: parseSkillTreeNodes(record.nodes),
    edges: parseSkillTreeEdges(record.edges),
    generationMode: record.generationMode as SkillTreeGenerationMode,
    warning: record.warning ?? undefined,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

@Injectable()
export class AssessmentService {
  private readonly logger = new Logger(AssessmentService.name);

  constructor(private readonly prisma: PrismaService) {}

  async generateQuestions(params: {
    nodeId: string;
    nodeTitle?: string;
    nodeDescription?: string;
    tags?: string[];
    difficulty?: QuestionDifficulty;
    count?: number;
    fallbackCount?: number;
    createdBy: string;
    language?: AssessmentLanguage;
  }): Promise<AssessmentGenerationResult> {
    const {
      nodeId,
      nodeTitle,
      nodeDescription,
      tags,
      difficulty = 'medium',
      count = 3,
      fallbackCount,
      createdBy,
      language = 'zh',
    } = params;
    const resolvedFallbackCount = Math.max(
      1,
      Math.min(10, Math.floor(fallbackCount ?? count)),
    );

    const nodeContext = await this.resolveNodeContext({
      nodeId,
      nodeTitle,
      nodeDescription,
      tags,
    });

    const providerPriority = this.resolveProviderPriority();
    const configuredKeys = providerPriority.filter(
      (provider) => !!this.readProviderApiKey(provider),
    );

    if (configuredKeys.length === 0) {
      const questions = await this.persistQuestions(
        this.buildMockQuestions({
          nodeId,
          nodeContext,
          difficulty,
          count: resolvedFallbackCount,
          createdBy,
          language,
          generationMode: 'mock',
        }),
      );

      return {
        nodeId,
        questions,
        generationMode: 'mock',
        warning:
          'No AI provider key configured (ANTHROPIC_API_KEY / GEMINI_API_KEY). Returned contextual mock questions instead.',
      };
    }

    for (const provider of providerPriority) {
      const apiKey = this.readProviderApiKey(provider);
      if (!apiKey) continue;

      try {
        const generatedQuestions = await this.retryOnTimeout({
          provider,
          operation: 'assessment generation',
          run: async () =>
            provider === 'claude'
              ? await this.generateQuestionsWithClaude({
                  apiKey,
                  nodeContext,
                  difficulty,
                  count,
                  language,
                })
              : await this.generateQuestionsWithGemini({
                  apiKey,
                  nodeContext,
                  difficulty,
                  count,
                  language,
                }),
        });

        const questions = await this.persistQuestions(
          generatedQuestions.map((question) =>
            this.toDraftQuestion({
              nodeId,
              createdBy,
              question,
              generationMode: 'ai',
            }),
          ),
        );

        return {
          nodeId,
          questions,
          generationMode: 'ai',
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `${provider} generation failed for node ${nodeId}: ${message}`,
        );
      }
    }

    const questions = await this.persistQuestions(
      this.buildMockQuestions({
        nodeId,
        nodeContext,
        difficulty,
        count: resolvedFallbackCount,
        createdBy,
        language,
        generationMode: 'manual-fallback',
      }),
    );

    return {
      nodeId,
      questions,
      generationMode: 'manual-fallback',
      warning:
        'AI service unavailable or returned invalid data. Please switch to manual question input.',
    };
  }

  async regenerateQuestions(params: {
    nodeId: string;
    nodeTitle?: string;
    nodeDescription?: string;
    tags?: string[];
    difficulty?: QuestionDifficulty;
    count?: number;
    fallbackCount?: number;
    createdBy: string;
    language?: AssessmentLanguage;
  }): Promise<AssessmentGenerationResult> {
    await this.prisma.assessmentAttempt.deleteMany({
      where: { nodeId: params.nodeId },
    });
    await this.prisma.assessmentQuestion.deleteMany({
      where: { nodeId: params.nodeId },
    });
    return this.generateQuestions(params);
  }

  async listQuestionsForNode(nodeId: string): Promise<AssessmentQuestion[]> {
    const questions = await this.prisma.assessmentQuestion.findMany({
      where: { nodeId },
      orderBy: { createdAt: 'asc' },
    });

    return questions.map(mapQuestionModel);
  }

  async createManualQuestion(params: {
    nodeId: string;
    prompt: string;
    options: string[];
    correctOptionIndex: number;
    difficulty: QuestionDifficulty;
    createdBy: string;
  }): Promise<AssessmentQuestion> {
    const {
      nodeId,
      prompt,
      options,
      correctOptionIndex,
      difficulty,
      createdBy,
    } = params;

    const record = await this.prisma.assessmentQuestion.create({
      data: {
        nodeId,
        prompt,
        options: options as Prisma.JsonArray,
        correctOptionIndex,
        difficulty,
        status: 'approved',
        createdBy,
        approvedBy: createdBy,
        generationMode: 'manual',
      },
    });

    return mapQuestionModel(record);
  }

  async approveQuestion(params: {
    nodeId: string;
    questionId: string;
    approvedBy: string;
  }): Promise<AssessmentQuestion> {
    const { nodeId, questionId, approvedBy } = params;
    const question = await this.prisma.assessmentQuestion.findFirst({
      where: { id: questionId, nodeId },
    });

    if (!question) {
      throw new NotFoundException(
        `Assessment question ${questionId} for node ${nodeId} was not found.`,
      );
    }

    if (question.status === 'approved') {
      return mapQuestionModel(question);
    }

    const updatedQuestion = await this.prisma.assessmentQuestion.update({
      where: { id: question.id },
      data: {
        status: 'approved',
        approvedBy,
      },
    });

    return mapQuestionModel(updatedQuestion);
  }

  async evaluateAnswer(params: {
    questionId: string;
    nodeId: string;
    selectedOptionIndex: number;
    userId?: string;
  }): Promise<AssessmentAnswerResult> {
    const { questionId, nodeId, selectedOptionIndex, userId } = params;
    const answerUserId = userId ?? 'demo-user';
    const node = await this.prisma.node.findUnique({
      where: { id: nodeId },
    });

    if (!node) {
      throw new NotFoundException(`Skill node ${nodeId} was not found.`);
    }

    if (this.readNodeStatus(node.metadata) !== 'available') {
      throw new BadRequestException(
        'This node is not available for answering yet. Please complete prerequisite nodes first.',
      );
    }

    const question = await this.prisma.assessmentQuestion.findFirst({
      where: { id: questionId, nodeId },
    });

    if (!question) {
      throw new NotFoundException(
        `Assessment question ${questionId} for node ${nodeId} was not found.`,
      );
    }

    if (question.status !== 'approved') {
      throw new BadRequestException(
        'Only approved questions can be answered. Please ask a teacher to approve this draft question first.',
      );
    }

    const isCorrect = question.correctOptionIndex === selectedOptionIndex;
    const attempt = await this.prisma.assessmentAttempt.create({
      data: {
        questionId: question.id,
        nodeId: question.nodeId,
        userId: answerUserId,
        selectedOptionIndex,
        isCorrect,
        status: isCorrect ? 'passed' : 'failed',
      },
    });

    let unlockedNodeIds: string[] = [];
    const scaffoldQuestions: AssessmentQuestion[] = [];
    let nodeStatus: SkillTreeNodeStatus = 'available';
    let nextAction: AssessmentAnswerResult['nextAction'] = 'retry';

    if (isCorrect) {
      const shouldMasterNode = await this.hasUserMasteredAllApprovedQuestions({
        nodeId: question.nodeId,
        userId: answerUserId,
      });

      if (shouldMasterNode) {
        unlockedNodeIds = await this.applyMasteryProgress(question.nodeId);
        nodeStatus = 'mastered';
        nextAction = 'unlock';
      }
    }

    return {
      isCorrect,
      correctOptionIndex: question.correctOptionIndex,
      nextAction,
      nodeStatus,
      unlockedNodeIds,
      scaffoldQuestions,
      attemptId: attempt.id,
    };
  }

  private async hasUserMasteredAllApprovedQuestions(params: {
    nodeId: string;
    userId: string;
  }): Promise<boolean> {
    const { nodeId, userId } = params;

    const approvedQuestions = await this.prisma.assessmentQuestion.findMany({
      where: {
        nodeId,
        status: 'approved',
      },
      select: { id: true },
    });

    if (approvedQuestions.length === 0) {
      return false;
    }

    const passedAttempts = await this.prisma.assessmentAttempt.findMany({
      where: {
        nodeId,
        userId,
        isCorrect: true,
      },
      select: { questionId: true },
    });

    const passedQuestionIds = new Set(
      passedAttempts.map((item) => item.questionId),
    );

    return approvedQuestions.every((question) =>
      passedQuestionIds.has(question.id),
    );
  }

  async generateSkillTreeDraft(params: {
    topic: string;
    difficulty: SkillTreeDifficulty;
    durationWeeks: number;
    targetNodeCount?: number;
    targetEdgeCount?: number;
    extraConstraints?: string;
    createdBy: string;
  }): Promise<SkillTreeDraft> {
    const {
      topic,
      difficulty,
      durationWeeks,
      targetNodeCount,
      targetEdgeCount,
      extraConstraints,
      createdBy,
    } = params;
    const resolvedTargetNodeCount =
      this.resolveTargetNodeCount(targetNodeCount);
    const resolvedTargetEdgeCount = this.resolveTargetEdgeCount(
      targetEdgeCount,
      resolvedTargetNodeCount,
    );
    const providerPriority = this.resolveProviderPriority();
    const configuredKeys = providerPriority.filter(
      (provider) => !!this.readProviderApiKey(provider),
    );

    if (configuredKeys.length === 0) {
      return mapDraftModel(
        await this.prisma.skillTreeDraft.create({
          data: this.buildMockSkillTreeDraft({
            topic,
            difficulty,
            durationWeeks,
            targetNodeCount: resolvedTargetNodeCount,
            targetEdgeCount: resolvedTargetEdgeCount,
            extraConstraints,
            createdBy,
            generationMode: 'mock',
          }),
        }),
      );
    }

    for (const provider of providerPriority) {
      const apiKey = this.readProviderApiKey(provider);
      if (!apiKey) continue;

      try {
        const payload = await this.retryOnTimeout({
          provider,
          operation: 'skill tree generation',
          run: async () =>
            provider === 'claude'
              ? await this.generateSkillTreeWithClaude({
                  apiKey,
                  topic,
                  difficulty,
                  durationWeeks,
                  targetNodeCount: resolvedTargetNodeCount,
                  targetEdgeCount: resolvedTargetEdgeCount,
                  extraConstraints,
                })
              : await this.generateSkillTreeWithGemini({
                  apiKey,
                  topic,
                  difficulty,
                  durationWeeks,
                  targetNodeCount: resolvedTargetNodeCount,
                  targetEdgeCount: resolvedTargetEdgeCount,
                  extraConstraints,
                }),
        });
        const normalizedPayload = this.normalizeSkillTreeDraftShape({
          payload,
          topic,
          durationWeeks,
          targetNodeCount: resolvedTargetNodeCount,
          targetEdgeCount: resolvedTargetEdgeCount,
        });

        const draft = await this.prisma.skillTreeDraft.create({
          data: {
            topic: normalizedPayload.topic,
            difficulty: normalizedPayload.difficulty,
            durationWeeks: normalizedPayload.durationWeeks,
            createdBy,
            nodes: toJsonArray(normalizedPayload.nodes),
            edges: toJsonArray(normalizedPayload.edges),
            generationMode: 'ai',
          },
        });

        return mapDraftModel(draft);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Skill tree generation failed via ${provider}: ${message}`,
        );
      }
    }

    return mapDraftModel(
      await this.prisma.skillTreeDraft.create({
        data: this.buildMockSkillTreeDraft({
          topic,
          difficulty,
          durationWeeks,
          targetNodeCount: resolvedTargetNodeCount,
          targetEdgeCount: resolvedTargetEdgeCount,
          extraConstraints,
          createdBy,
          generationMode: 'mock',
          warning:
            'AI service unavailable or returned invalid data. Returned mock draft instead.',
        }),
      }),
    );
  }

  private async resolveNodeContext(params: {
    nodeId: string;
    nodeTitle?: string;
    nodeDescription?: string;
    tags?: string[];
  }): Promise<NodeContext> {
    const { nodeId, nodeTitle, nodeDescription, tags } = params;

    if (nodeTitle?.trim()) {
      return {
        title: nodeTitle.trim(),
        description: nodeDescription?.trim() || undefined,
        tags: tags?.filter((tag) => tag.trim().length > 0),
      };
    }

    const node = await this.prisma.node.findUnique({
      where: { id: nodeId },
    });

    if (!node) {
      throw new NotFoundException(`Skill node ${nodeId} was not found.`);
    }

    const metadata = isRecord(node.metadata) ? node.metadata : {};
    const metadataLabel =
      typeof metadata.label === 'string' ? metadata.label.trim() : '';
    const metadataDescription =
      typeof metadata.description === 'string'
        ? metadata.description.trim()
        : '';
    const metadataTags = Array.isArray(metadata.tags)
      ? metadata.tags
          .filter((tag): tag is string => typeof tag === 'string')
          .map((tag) => tag.trim())
          .filter(Boolean)
      : undefined;

    return {
      title: metadataLabel || node.title,
      description: metadataDescription || undefined,
      tags: metadataTags,
    };
  }

  private buildMockQuestions(params: {
    nodeId: string;
    nodeContext: NodeContext;
    difficulty: QuestionDifficulty;
    count: number;
    createdBy: string;
    language: AssessmentLanguage;
    generationMode: AssessmentGenerationMode;
  }): AssessmentQuestion[] {
    const {
      nodeId,
      nodeContext,
      difficulty,
      count,
      createdBy,
      language,
      generationMode,
    } = params;

    const templates = this.buildMockTemplates({
      nodeContext,
      difficulty,
      language,
    });

    return Array.from({ length: count }, (_, index) => {
      const template = templates[index % templates.length];
      return this.toDraftQuestion({
        nodeId,
        createdBy,
        question: template,
        generationMode,
      });
    });
  }

  private buildMockTemplates(params: {
    nodeContext: NodeContext;
    difficulty: QuestionDifficulty;
    language: AssessmentLanguage;
  }): GeminiQuestionPayload[] {
    const { nodeContext, difficulty, language } = params;
    const { title, description, tags } = nodeContext;
    const tagLabel =
      tags && tags.length > 0
        ? tags.slice(0, 3).join(language === 'zh' ? '、' : ', ')
        : language === 'zh'
          ? '该技能节点的核心概念'
          : 'the node core concepts';
    const safeDescription =
      description ||
      (language === 'zh'
        ? `理解并应用 ${title} 的核心知识。`
        : `Understand and apply the core ideas behind ${title}.`);

    if (language === 'en') {
      return [
        {
          prompt: `What is the best learning goal for the skill node "${title}"?`,
          options: [
            safeDescription,
            `Memorize unrelated terminology without using ${title}.`,
            `Skip ${title} and only study deployment tools.`,
            `Focus only on UI color choices and ignore logic.`,
          ],
          correctOptionIndex: 0,
          difficulty,
        },
        {
          prompt: `Which topic should a quiz for "${title}" focus on first?`,
          options: [
            `Any random topic outside of ${title}.`,
            `${tagLabel}`,
            'A long history of unrelated programming languages.',
            'Personal opinions with no technical basis.',
          ],
          correctOptionIndex: 1,
          difficulty,
        },
        {
          prompt: `If a learner struggles with "${title}", what is the most useful next action?`,
          options: [
            `Review the prerequisites and key examples related to ${title}.`,
            'Delete the node from the learning tree immediately.',
            'Mark the skill as mastered without any evidence.',
            'Switch to an unrelated advanced topic.',
          ],
          correctOptionIndex: 0,
          difficulty,
        },
      ];
    }

    return [
      {
        prompt: `关于技能节点「${title}」，最合理的学习目标是什么？`,
        options: [
          safeDescription,
          `只记忆与 ${title} 无关的术语，不做任何应用。`,
          `跳过 ${title}，直接学习完全不相关的部署工具。`,
          '只关注界面颜色，不理解技能本身的逻辑。',
        ],
        correctOptionIndex: 0,
        difficulty,
      },
      {
        prompt: `如果要为「${title}」生成一道入门测验题，最应该优先围绕什么内容？`,
        options: [
          '完全无关的随机知识点。',
          tagLabel,
          '与课程目标无关的主观感受。',
          '只要求学生背诵界面截图。',
        ],
        correctOptionIndex: 1,
        difficulty,
      },
      {
        prompt: `当学生在「${title}」这个节点答错时，最合适的后续动作是什么？`,
        options: [
          `回到 ${title} 的先修知识，并提供更基础的 scaffold 题目。`,
          '直接把该节点标记为 mastered。',
          '删除整棵树避免继续学习。',
          '改做一个完全无关的高级主题。',
        ],
        correctOptionIndex: 0,
        difficulty,
      },
    ];
  }

  private async persistQuestions(
    questions: AssessmentQuestion[],
  ): Promise<AssessmentQuestion[]> {
    const savedQuestions = await Promise.all(
      questions.map(async (question) => {
        const record = await this.prisma.assessmentQuestion.upsert({
          where: { id: question.id },
          update: {
            nodeId: question.nodeId,
            prompt: question.prompt,
            options: question.options as Prisma.JsonArray,
            correctOptionIndex: question.correctOptionIndex,
            difficulty: question.difficulty,
            status: question.status,
            createdBy: question.createdBy,
            approvedBy: question.approvedBy ?? null,
            generationMode: question.generationMode,
          },
          create: {
            id: question.id,
            nodeId: question.nodeId,
            prompt: question.prompt,
            options: question.options as Prisma.JsonArray,
            correctOptionIndex: question.correctOptionIndex,
            difficulty: question.difficulty,
            status: question.status,
            createdBy: question.createdBy,
            approvedBy: question.approvedBy ?? null,
            generationMode: question.generationMode,
          },
        });

        return mapQuestionModel(record);
      }),
    );

    return savedQuestions;
  }

  private async createScaffoldQuestions(params: {
    sourceQuestion: AssessmentQuestionModel;
    count: number;
    createdBy: string;
  }): Promise<AssessmentQuestion[]> {
    const { sourceQuestion, count, createdBy } = params;
    const sourceOptions = parseStringArray(sourceQuestion.options);
    const scaffoldDifficulty = 'easy' as QuestionDifficulty;
    const scaffoldOptions =
      sourceOptions.length === 4
        ? sourceOptions
        : [
            '回到先修知识重新理解概念',
            '继续当前流程但减少干扰项',
            '只记忆少量核心术语',
            '先做一个更简单的相关练习',
          ];

    const questions = Array.from({ length: count }, (_, index) => ({
      id: generateId(`scaffold_${index + 1}`),
      nodeId: sourceQuestion.nodeId,
      prompt: `Scaffold: 请先复习与「${sourceQuestion.prompt}」相关的基础知识。`,
      options: scaffoldOptions,
      correctOptionIndex: 0,
      difficulty: scaffoldDifficulty,
      status: 'approved' as const,
      createdBy,
      approvedBy: createdBy,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      generationMode: 'manual-fallback' as const,
    }));

    return this.persistQuestions(questions);
  }

  private async applyMasteryProgress(nodeId: string): Promise<string[]> {
    const node = await this.prisma.node.findUnique({
      where: { id: nodeId },
      include: {
        sourceEdges: true,
        targetEdges: true,
      },
    });

    if (!node) {
      throw new NotFoundException(`Skill node ${nodeId} was not found.`);
    }

    await this.prisma.node.update({
      where: { id: node.id },
      data: {
        metadata: this.mergeNodeStatus(node.metadata, 'mastered'),
      },
    });

    const outgoingEdges = await this.prisma.edge.findMany({
      where: { treeId: node.treeId, sourceNodeId: node.id },
    });
    const unlockedNodeIds: string[] = [];
    const uniqueTargetNodeIds = Array.from(
      new Set(outgoingEdges.map((edge) => edge.targetNodeId)),
    );

    for (const targetNodeId of uniqueTargetNodeIds) {
      const targetNode = await this.prisma.node.findUnique({
        where: { id: targetNodeId },
      });

      if (!targetNode) continue;
      const targetStatus = this.readNodeStatus(targetNode.metadata);
      if (targetStatus === 'mastered' || targetStatus === 'available') continue;

      const incomingEdges = await this.prisma.edge.findMany({
        where: { treeId: node.treeId, targetNodeId: targetNode.id },
      });
      const prerequisiteNodeIds = Array.from(
        new Set(incomingEdges.map((edge) => edge.sourceNodeId)),
      );
      let prerequisitesMastered = true;

      for (const prerequisiteNodeId of prerequisiteNodeIds) {
        const prerequisiteNode = await this.prisma.node.findUnique({
          where: { id: prerequisiteNodeId },
        });
        if (
          !prerequisiteNode ||
          this.readNodeStatus(prerequisiteNode.metadata) !== 'mastered'
        ) {
          prerequisitesMastered = false;
          break;
        }
      }

      if (!prerequisitesMastered) continue;

      const nextMetadata = this.mergeNodeStatus(
        targetNode.metadata,
        'available',
      );
      await this.prisma.node.update({
        where: { id: targetNode.id },
        data: { metadata: nextMetadata },
      });
      unlockedNodeIds.push(targetNode.id);
    }

    return unlockedNodeIds;
  }

  private mergeNodeStatus(
    metadata: Prisma.JsonValue | null,
    status: SkillTreeNodeStatus,
  ) {
    const baseMetadata = isRecord(metadata) ? { ...metadata } : {};
    baseMetadata.status = status;
    return baseMetadata as Prisma.JsonObject;
  }

  private readNodeStatus(
    metadata: Prisma.JsonValue | null,
  ): SkillTreeNodeStatus {
    if (!isRecord(metadata)) return 'locked';
    const status = metadata.status;
    if (
      status === 'locked' ||
      status === 'available' ||
      status === 'mastered'
    ) {
      return status;
    }
    return 'locked';
  }

  private resolveProviderPriority(): AIProvider[] {
    const configuredProvider = process.env.AI_PROVIDER?.trim().toLowerCase();

    if (configuredProvider === 'gemini') {
      return ['gemini', 'claude'];
    }

    if (configuredProvider === 'claude' || configuredProvider === 'anthropic') {
      return ['claude', 'gemini'];
    }

    const hasClaude = !!this.readProviderApiKey('claude');
    const hasGemini = !!this.readProviderApiKey('gemini');

    if (hasClaude && hasGemini) {
      return ['claude', 'gemini'];
    }

    if (hasClaude) {
      return ['claude', 'gemini'];
    }

    if (hasGemini) {
      return ['gemini', 'claude'];
    }

    return ['claude', 'gemini'];
  }

  private readProviderApiKey(provider: AIProvider): string | null {
    const raw =
      provider === 'claude'
        ? process.env.ANTHROPIC_API_KEY
        : process.env.GEMINI_API_KEY;
    const normalized = raw?.trim();
    return normalized ? normalized : null;
  }

  private stripMarkdownFence(raw: string): string {
    return raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }

  private extractJsonObjectText(raw: string): string {
    const cleaned = this.stripMarkdownFence(raw);
    if (!cleaned) {
      throw new Error('Model returned an empty response.');
    }

    if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
      return cleaned;
    }

    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return cleaned.slice(firstBrace, lastBrace + 1).trim();
    }

    throw new Error('Model returned non-JSON text.');
  }

  private extractClaudeText(response: ClaudeMessageResponse): string {
    const joinedText =
      response.content
        ?.filter((part) => part.type === 'text')
        .map((part) => part.text ?? '')
        .join('')
        .trim() ?? '';

    if (joinedText) {
      return this.extractJsonObjectText(joinedText);
    }

    if (response.error?.message) {
      throw new Error(response.error.message);
    }

    throw new Error('Claude returned no text content.');
  }

  private resolveAiTimeoutMs(): number {
    const raw = Number(process.env.AI_REQUEST_TIMEOUT_MS ?? '30000');
    if (!Number.isFinite(raw) || raw <= 0) {
      return 30000;
    }
    return Math.floor(raw);
  }

  private resolveAiTimeoutRetryCount(): number {
    const raw = Number(process.env.AI_TIMEOUT_RETRY_COUNT ?? '1');
    if (!Number.isFinite(raw) || raw < 0) {
      return 1;
    }
    return Math.floor(raw);
  }

  private isTimeoutError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return message.toLowerCase().includes('timeout');
  }

  private async retryOnTimeout<T>(params: {
    provider: AIProvider;
    operation: string;
    run: () => Promise<T>;
  }): Promise<T> {
    const retries = this.resolveAiTimeoutRetryCount();

    for (let attempt = 0; ; attempt += 1) {
      try {
        return await params.run();
      } catch (error) {
        if (!this.isTimeoutError(error) || attempt >= retries) {
          throw error;
        }

        const delayMs = Math.min(3000, 500 * (attempt + 1));
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `${params.provider} ${params.operation} timeout on attempt ${attempt + 1}; retrying in ${delayMs}ms: ${message}`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  private async fetchWithTimeout(
    provider: AIProvider,
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    const timeoutMs = this.resolveAiTimeoutMs();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`${provider} request timeout after ${timeoutMs}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private async generateQuestionsWithGemini(params: {
    apiKey: string;
    nodeContext: NodeContext;
    difficulty: QuestionDifficulty;
    count: number;
    language: AssessmentLanguage;
  }): Promise<GeminiQuestionPayload[]> {
    const { apiKey, nodeContext, difficulty, count, language } = params;
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

    const response = await this.fetchWithTimeout(
      'gemini',
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: buildNodeAssessmentSystemPrompt().replace(
                  '{count}',
                  String(count),
                ),
              },
            ],
          },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: buildNodeAssessmentUserPrompt({
                    nodeTitle: nodeContext.title,
                    nodeDescription: nodeContext.description,
                    tags: nodeContext.tags,
                    difficulty,
                    count,
                    language,
                  }),
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json',
            responseJsonSchema: geminiAssessmentResponseJsonSchema,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Gemini HTTP ${response.status}: ${errorText.slice(0, 400)}`,
      );
    }

    const raw = (await response.json()) as GeminiGenerateContentResponse;
    const generatedText = this.extractGeminiJsonText(raw);
    const parsedPayload = assessmentGenerationPayloadSchema.parse(
      JSON.parse(generatedText),
    );

    return parsedPayload.questions;
  }

  private async generateQuestionsWithClaude(params: {
    apiKey: string;
    nodeContext: NodeContext;
    difficulty: QuestionDifficulty;
    count: number;
    language: AssessmentLanguage;
  }): Promise<GeminiQuestionPayload[]> {
    const { apiKey, nodeContext, difficulty, count, language } = params;
    const model = process.env.ANTHROPIC_MODEL?.trim() || 'claude-opus-4.5';

    const baseUrl = normalizeAnthropicBaseUrl(process.env.ANTHROPIC_BASE_URL);
    const response = await this.fetchWithTimeout(
      'claude',
      `${baseUrl}/v1/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          Authorization: `Bearer ${apiKey}`,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          temperature: 0.3,
          system: buildNodeAssessmentSystemPrompt().replace(
            '{count}',
            String(count),
          ),
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: buildNodeAssessmentUserPrompt({
                    nodeTitle: nodeContext.title,
                    nodeDescription: nodeContext.description,
                    tags: nodeContext.tags,
                    difficulty,
                    count,
                    language,
                  }),
                },
              ],
            },
          ],
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Claude HTTP ${response.status}: ${errorText.slice(0, 400)}`,
      );
    }

    const raw = (await response.json()) as ClaudeMessageResponse;
    const generatedText = this.extractClaudeText(raw);
    const parsedPayload = assessmentGenerationPayloadSchema.parse(
      JSON.parse(generatedText),
    );

    return parsedPayload.questions;
  }

  private async generateSkillTreeWithGemini(params: {
    apiKey: string;
    topic: string;
    difficulty: SkillTreeDifficulty;
    durationWeeks: number;
    targetNodeCount: number;
    targetEdgeCount: number;
    extraConstraints?: string;
  }): Promise<GeminiSkillTreePayload> {
    const {
      apiKey,
      topic,
      difficulty,
      durationWeeks,
      targetNodeCount,
      targetEdgeCount,
      extraConstraints,
    } = params;
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

    const response = await this.fetchWithTimeout(
      'gemini',
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: buildSkillTreeSystemPrompt() }],
          },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: buildSkillTreeUserPrompt({
                    topic,
                    difficulty,
                    durationWeeks,
                    targetNodeCount,
                    targetEdgeCount,
                    extraConstraints,
                  }),
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseJsonSchema: geminiSkillTreeResponseJsonSchema,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Gemini HTTP ${response.status}: ${errorText.slice(0, 400)}`,
      );
    }

    const raw = (await response.json()) as GeminiGenerateContentResponse;
    const generatedText = this.extractGeminiJsonText(raw);
    return skillTreeDraftPayloadSchema.parse(JSON.parse(generatedText));
  }

  private async generateSkillTreeWithClaude(params: {
    apiKey: string;
    topic: string;
    difficulty: SkillTreeDifficulty;
    durationWeeks: number;
    targetNodeCount: number;
    targetEdgeCount: number;
    extraConstraints?: string;
  }): Promise<GeminiSkillTreePayload> {
    const {
      apiKey,
      topic,
      difficulty,
      durationWeeks,
      targetNodeCount,
      targetEdgeCount,
      extraConstraints,
    } = params;
    const model = process.env.ANTHROPIC_MODEL?.trim() || 'claude-opus-4.5';

    const baseUrl = normalizeAnthropicBaseUrl(process.env.ANTHROPIC_BASE_URL);
    const response = await this.fetchWithTimeout(
      'claude',
      `${baseUrl}/v1/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          Authorization: `Bearer ${apiKey}`,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          temperature: 0.2,
          system: buildSkillTreeSystemPrompt(),
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: buildSkillTreeUserPrompt({
                    topic,
                    difficulty,
                    durationWeeks,
                    targetNodeCount,
                    targetEdgeCount,
                    extraConstraints,
                  }),
                },
              ],
            },
          ],
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Claude HTTP ${response.status}: ${errorText.slice(0, 400)}`,
      );
    }

    const raw = (await response.json()) as ClaudeMessageResponse;
    const generatedText = this.extractClaudeText(raw);
    return skillTreeDraftPayloadSchema.parse(JSON.parse(generatedText));
  }

  private resolveTargetNodeCount(value?: number): number {
    const defaultCount = 12;
    const candidate =
      typeof value === 'number' && Number.isFinite(value)
        ? Math.round(value)
        : defaultCount;
    return Math.min(30, Math.max(1, candidate));
  }

  private resolveTargetEdgeCount(
    value: number | undefined,
    nodeCount: number,
  ): number {
    const maxByNodeCount = Math.floor((nodeCount * (nodeCount - 1)) / 2);
    const maxAllowed = Math.min(60, Math.max(0, maxByNodeCount));
    const minConnectedCount = Math.min(Math.max(nodeCount - 1, 0), maxAllowed);
    const defaultCount = minConnectedCount;
    const candidate =
      typeof value === 'number' && Number.isFinite(value)
        ? Math.round(value)
        : defaultCount;
    return Math.min(maxAllowed, Math.max(minConnectedCount, candidate));
  }

  private normalizeSkillTreeDraftShape(params: {
    payload: GeminiSkillTreePayload;
    topic: string;
    durationWeeks: number;
    targetNodeCount: number;
    targetEdgeCount: number;
  }): GeminiSkillTreePayload {
    const { payload, topic, durationWeeks, targetNodeCount, targetEdgeCount } =
      params;
    const normalizedNodeCount = this.resolveTargetNodeCount(targetNodeCount);
    const normalizedDurationWeeks = Math.min(
      52,
      Math.max(1, Math.round(durationWeeks)),
    );
    const baseSlug =
      topic
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'topic';

    const uniqueNodes: SkillTreeDraftNode[] = [];
    const nodeIdSet = new Set<string>();
    for (const node of payload.nodes) {
      const id = node.id.trim();
      const title = node.title.trim();
      const description = node.description.trim();
      if (!id || !title || !description || nodeIdSet.has(id)) continue;
      uniqueNodes.push({ id, title, description });
      nodeIdSet.add(id);
      if (uniqueNodes.length >= normalizedNodeCount) break;
    }

    let counter = 1;
    while (uniqueNodes.length < normalizedNodeCount) {
      const id = `${baseSlug}-extra-${counter}`;
      counter += 1;
      if (nodeIdSet.has(id)) continue;
      nodeIdSet.add(id);
      const moduleNumber = uniqueNodes.length + 1;
      uniqueNodes.push({
        id,
        title: `${topic} Module ${moduleNumber}`,
        description: `Supplementary concept ${moduleNumber} for ${topic}.`,
      });
    }

    const nodeIndexMap = new Map<string, number>();
    uniqueNodes.forEach((node, index) => {
      nodeIndexMap.set(node.id, index);
    });

    const normalizedEdgeCount = this.resolveTargetEdgeCount(
      targetEdgeCount,
      uniqueNodes.length,
    );
    const progressiveEdgeCandidates =
      this.buildProgressiveEdgeCandidates(uniqueNodes);
    const candidateEdgeIndex = new Map<string, number>();
    progressiveEdgeCandidates.forEach((edge, index) => {
      candidateEdgeIndex.set(`${edge.sourceId}->${edge.targetId}`, index);
    });

    const uniqueEdges: SkillTreeDraftEdge[] = [];
    const edgeSet = new Set<string>();
    const pushEdge = (edge: SkillTreeDraftEdge) => {
      if (uniqueEdges.length >= normalizedEdgeCount) return;
      const edgeKey = `${edge.sourceId}->${edge.targetId}`;
      if (edgeSet.has(edgeKey)) return;
      edgeSet.add(edgeKey);
      uniqueEdges.push(edge);
    };

    // 1) Always keep a coherent learning backbone (module i -> i+1).
    for (
      let sourceIndex = 0;
      sourceIndex < uniqueNodes.length - 1 &&
      uniqueEdges.length < normalizedEdgeCount;
      sourceIndex += 1
    ) {
      pushEdge({
        sourceId: uniqueNodes[sourceIndex].id,
        targetId: uniqueNodes[sourceIndex + 1].id,
      });
    }

    const maxAiGap = Math.max(2, Math.ceil(uniqueNodes.length / 4));
    const aiPreferredEdges: SkillTreeDraftEdge[] = [];
    for (const edge of payload.edges) {
      const sourceId = edge.sourceId.trim();
      const targetId = edge.targetId.trim();
      if (!sourceId || !targetId || sourceId === targetId) continue;
      const sourceIndex = nodeIndexMap.get(sourceId);
      const targetIndex = nodeIndexMap.get(targetId);
      if (sourceIndex === undefined || targetIndex === undefined) continue;
      if (sourceIndex === targetIndex) continue;
      const fromIndex = Math.min(sourceIndex, targetIndex);
      const toIndex = Math.max(sourceIndex, targetIndex);
      const gap = toIndex - fromIndex;
      if (gap <= 0 || gap > maxAiGap) continue;
      aiPreferredEdges.push({
        sourceId: uniqueNodes[fromIndex].id,
        targetId: uniqueNodes[toIndex].id,
      });
    }

    aiPreferredEdges.sort((left, right) => {
      const leftKey = `${left.sourceId}->${left.targetId}`;
      const rightKey = `${right.sourceId}->${right.targetId}`;
      return (
        (candidateEdgeIndex.get(leftKey) ?? Number.MAX_SAFE_INTEGER) -
        (candidateEdgeIndex.get(rightKey) ?? Number.MAX_SAFE_INTEGER)
      );
    });

    // 2) Reuse AI-proposed edges that are still pedagogically local.
    for (const edge of aiPreferredEdges) {
      pushEdge(edge);
    }

    // 3) Fill remaining slots with nearest-neighbor prerequisite links first.
    for (const edge of progressiveEdgeCandidates) {
      pushEdge(edge);
      if (uniqueEdges.length >= normalizedEdgeCount) break;
    }

    return {
      ...payload,
      durationWeeks: normalizedDurationWeeks,
      nodes: uniqueNodes,
      edges: uniqueEdges,
    };
  }

  private buildProgressiveEdgeCandidates(
    nodes: SkillTreeDraftNode[],
  ): SkillTreeDraftEdge[] {
    const candidates: SkillTreeDraftEdge[] = [];

    for (let gap = 1; gap < nodes.length; gap += 1) {
      for (
        let sourceIndex = 0;
        sourceIndex + gap < nodes.length;
        sourceIndex += 1
      ) {
        const targetIndex = sourceIndex + gap;
        candidates.push({
          sourceId: nodes[sourceIndex].id,
          targetId: nodes[targetIndex].id,
        });
      }
    }

    return candidates;
  }

  private buildMockSkillTreeNodes(
    topic: string,
    targetNodeCount: number,
  ): SkillTreeDraftNode[] {
    const nodeCount = this.resolveTargetNodeCount(targetNodeCount);
    const baseSlug =
      topic
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'topic';

    return Array.from({ length: nodeCount }, (_, index) => {
      const moduleNumber = index + 1;
      return {
        id: `${baseSlug}-${moduleNumber}`,
        title:
          index === 0
            ? `${topic} Foundations`
            : `${topic} Module ${moduleNumber}`,
        description:
          index === 0
            ? `Foundational concepts for ${topic}.`
            : `Practical concept ${moduleNumber} for ${topic}.`,
      };
    });
  }

  private buildDagEdgesForCount(
    nodes: SkillTreeDraftNode[],
    targetEdgeCount: number,
  ): SkillTreeDraftEdge[] {
    const edgeCount = this.resolveTargetEdgeCount(
      targetEdgeCount,
      nodes.length,
    );
    return this.buildProgressiveEdgeCandidates(nodes).slice(0, edgeCount);
  }

  private buildMockSkillTreeDraft(params: {
    topic: string;
    difficulty: SkillTreeDifficulty;
    durationWeeks: number;
    targetNodeCount: number;
    targetEdgeCount: number;
    extraConstraints?: string;
    createdBy: string;
    generationMode: SkillTreeGenerationMode;
    warning?: string;
  }): Prisma.SkillTreeDraftCreateInput {
    const {
      topic,
      difficulty,
      durationWeeks,
      targetNodeCount,
      targetEdgeCount,
      createdBy,
      generationMode,
      warning,
    } = params;
    const nodes = this.buildMockSkillTreeNodes(topic, targetNodeCount);
    const edges = this.buildDagEdgesForCount(nodes, targetEdgeCount);

    return {
      topic,
      difficulty,
      durationWeeks,
      createdBy,
      nodes: toJsonArray(nodes),
      edges: toJsonArray(edges),
      generationMode,
      warning,
    };
  }

  private extractGeminiJsonText(
    response: GeminiGenerateContentResponse,
  ): string {
    const firstCandidate = response.candidates?.[0];
    const joinedText =
      firstCandidate?.content?.parts
        ?.map((part) => part.text ?? '')
        .join('')
        .trim() ?? '';

    if (joinedText) {
      return this.extractJsonObjectText(joinedText);
    }

    const blockReason = response.promptFeedback?.blockReason;
    const blockMessage = response.promptFeedback?.blockReasonMessage;

    if (blockReason) {
      throw new Error(
        `Gemini blocked the prompt: ${blockReason}${blockMessage ? ` (${blockMessage})` : ''}`,
      );
    }

    throw new Error('Gemini returned no candidate text.');
  }

  private toDraftQuestion(params: {
    nodeId: string;
    createdBy: string;
    question: GeminiQuestionPayload;
    generationMode: AssessmentGenerationMode;
  }): AssessmentQuestion {
    const { nodeId, createdBy, question, generationMode } = params;
    const now = new Date().toISOString();

    return {
      id: generateId('assq'),
      nodeId,
      prompt: question.prompt,
      options: question.options,
      correctOptionIndex: question.correctOptionIndex,
      difficulty: question.difficulty,
      status: 'draft',
      createdBy,
      approvedBy: undefined,
      createdAt: now,
      updatedAt: now,
      generationMode,
    };
  }
}
