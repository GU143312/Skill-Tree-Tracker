import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AssessmentController } from '../src/assessment/assessment.controller';
import { AssessmentService } from '../src/assessment/assessment.service';
import { AuthGuard } from '../src/auth/auth.guard';
import type {
  AssessmentAnswerResult,
  AssessmentGenerationResult,
  AssessmentQuestion,
} from '../src/assessment/assessment.types';
import { PrismaService } from '../src/prisma.service';

type NodeRecord = {
  id: string;
  title: string;
  treeId: string;
  metadata: Record<string, unknown>;
};

type QuestionRecord = AssessmentQuestion;

type AttemptRecord = {
  id: string;
  nodeId: string;
  questionId: string;
  userId: string;
  selectedOptionIndex: number;
  isCorrect: boolean;
  status: string;
  createdAt: Date;
};

type DraftRecord = {
  id: string;
  topic: string;
  difficulty: string;
  durationWeeks: number;
  createdBy: string;
  nodes: unknown;
  edges: unknown;
  generationMode: string;
  warning: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function readNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' ? value : fallback;
}

describe('AssessmentController (e2e)', () => {
  let app: INestApplication<App>;
  const nodeStore = new Map<string, NodeRecord>([
    [
      'test-node-id',
      {
        id: 'test-node-id',
        title: 'React Hooks',
        treeId: 'tree-1',
        metadata: {
          label: 'React Hooks',
          description: 'Hook basics',
          status: 'available',
        },
      },
    ],
    [
      'downstream-node-id',
      {
        id: 'downstream-node-id',
        title: 'React Effects',
        treeId: 'tree-1',
        metadata: {
          label: 'React Effects',
          description: 'Effect basics',
          status: 'locked',
        },
      },
    ],
  ]);
  const questionStore = new Map<string, QuestionRecord>();
  const attemptStore: AttemptRecord[] = [];
  const draftStore: DraftRecord[] = [];
  const prismaMock = {
    node: {
      findUnique: jest.fn(
        ({ where }: { where: { id: string } }) =>
          nodeStore.get(where.id) ?? null,
      ),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: string };
          data: { metadata?: Record<string, unknown> };
        }) => {
          const current = nodeStore.get(where.id);
          if (!current) return null;
          const next: NodeRecord = {
            ...current,
            ...(data.metadata ? { metadata: data.metadata } : {}),
          };
          nodeStore.set(where.id, next);
          return next;
        },
      ),
    },
    edge: {
      findMany: jest.fn(
        ({ where }: { where: { treeId: string; sourceNodeId: string } }) =>
          where.sourceNodeId === 'test-node-id'
            ? [
                {
                  id: 'edge-1',
                  treeId: where.treeId,
                  sourceNodeId: 'test-node-id',
                  targetNodeId: 'downstream-node-id',
                },
              ]
            : [],
      ),
    },
    assessmentQuestion: {
      findMany: jest.fn(
        ({ where }: { where: { nodeId: string; status?: string } }) =>
          Array.from(questionStore.values()).filter(
            (question) =>
              question.nodeId === where.nodeId &&
              (!where.status || question.status === where.status),
          ),
      ),
      findFirst: jest.fn(
        ({ where }: { where: { id: string; nodeId: string } }) =>
          Array.from(questionStore.values()).find(
            (question) =>
              question.id === where.id && question.nodeId === where.nodeId,
          ) ?? null,
      ),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: string };
          data: {
            status?: string;
            approvedBy?: string | null;
          };
        }): QuestionRecord | null => {
          const current = questionStore.get(where.id);
          if (!current) return null;
          const record: QuestionRecord = {
            ...current,
            ...(data.status ? { status: data.status } : {}),
            approvedBy:
              typeof data.approvedBy === 'string'
                ? data.approvedBy
                : current.approvedBy,
            updatedAt: new Date('2026-04-11T00:00:00.000Z'),
          };
          questionStore.set(where.id, record);
          return record;
        },
      ),
      upsert: jest.fn(
        ({
          create,
        }: {
          create: {
            id: string;
            nodeId: string;
            prompt: string;
            options: unknown;
            correctOptionIndex: number;
            difficulty: string;
            status: string;
            createdBy: string;
            approvedBy: string | null;
            generationMode: string;
          };
        }): QuestionRecord => {
          const now = new Date('2026-04-11T00:00:00.000Z');
          const record: QuestionRecord = {
            id: create.id,
            ...create,
            createdAt: now,
            updatedAt: now,
          };
          questionStore.set(create.id, record);
          return record;
        },
      ),
      create: jest.fn(
        ({
          data,
        }: {
          data: {
            nodeId: string;
            prompt: string;
            options: unknown;
            correctOptionIndex: number;
            difficulty: string;
            status: string;
            createdBy: string;
            approvedBy: string | null;
            generationMode: string;
          };
        }): QuestionRecord => {
          const id = `manual-${questionStore.size + 1}`;
          const now = new Date('2026-04-11T00:00:00.000Z');
          const record: QuestionRecord = {
            id,
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          questionStore.set(id, record);
          return record;
        },
      ),
    },
    assessmentAttempt: {
      findMany: jest.fn(
        ({
          where,
        }: {
          where: { nodeId: string; userId: string; isCorrect: boolean };
        }) =>
          attemptStore.filter(
            (attempt) =>
              attempt.nodeId === where.nodeId &&
              attempt.userId === where.userId &&
              attempt.isCorrect === where.isCorrect,
          ),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const record: AttemptRecord = {
          id: `attempt-${attemptStore.length + 1}`,
          nodeId: String(data.nodeId),
          questionId: String(data.questionId),
          userId: String(data.userId),
          selectedOptionIndex: Number(data.selectedOptionIndex),
          isCorrect: Boolean(data.isCorrect),
          status: String(data.status),
          createdAt: new Date('2026-04-11T00:00:00.000Z'),
        };
        attemptStore.push(record);
        return record;
      }),
    },
    skillTreeDraft: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const record: DraftRecord = {
          id: `draft-${draftStore.length + 1}`,
          topic: readString(data.topic),
          difficulty: readString(data.difficulty),
          durationWeeks: readNumber(data.durationWeeks),
          createdBy: readString(data.createdBy),
          nodes: data.nodes,
          edges: data.edges,
          generationMode: readString(data.generationMode),
          warning: typeof data.warning === 'string' ? data.warning : null,
          createdAt: new Date('2026-04-11T00:00:00.000Z'),
          updatedAt: new Date('2026-04-11T00:00:00.000Z'),
        };
        draftStore.push(record);
        return record;
      }),
    },
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AssessmentController],
      providers: [
        AssessmentService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (context: {
          switchToHttp: () => {
            getRequest: () => { user?: { userId: string; role: string } };
          };
        }) => {
          const request = context.switchToHttp().getRequest();
          request.user = { userId: 'teacher-1', role: 'teacher' };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    questionStore.clear();
    attemptStore.length = 0;
    draftStore.length = 0;
    nodeStore.set('test-node-id', {
      id: 'test-node-id',
      title: 'React Hooks',
      treeId: 'tree-1',
      metadata: {
        label: 'React Hooks',
        description: 'Hook basics',
        status: 'available',
      },
    });
    nodeStore.set('downstream-node-id', {
      id: 'downstream-node-id',
      title: 'React Effects',
      treeId: 'tree-1',
      metadata: {
        label: 'React Effects',
        description: 'Effect basics',
        status: 'locked',
      },
    });
  });

  it('POST /nodes/:nodeId/assessments/generate 应该返回 mock 题目列表', async () => {
    const nodeId = 'test-node-id';

    const res = await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/generate`)
      .send({
        nodeTitle: 'React Hooks',
        nodeDescription: 'Understand effect, state, and dependency updates.',
        tags: ['react', 'hooks', 'frontend'],
        difficulty: 'medium',
        count: 2,
        createdBy: 'test-teacher',
        language: 'en',
      })
      .expect(201);

    const body = res.body as AssessmentGenerationResult;

    expect(body).toHaveProperty('nodeId', nodeId);
    expect(body.generationMode).toBe('mock');
    expect(Array.isArray(body.questions)).toBe(true);
    expect(body.questions).toHaveLength(2);
    expect(body.questions[0]).toMatchObject({
      nodeId,
      difficulty: 'medium',
      status: 'draft',
    });
  });

  it('POST /nodes/:nodeId/assessments/generate 输入非法时应返回 400', async () => {
    const nodeId = 'test-node-id';

    await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/generate`)
      .send({
        nodeTitle: 'React Hooks',
        count: 0,
      })
      .expect(400);
  });

  it('POST /nodes/:nodeId/assessments/manual 应该返回一条已审批题目', async () => {
    const nodeId = 'test-node-id';

    const res = await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/manual`)
      .send({
        prompt: 'When does useEffect run?',
        options: [
          'After every render',
          'Only on mount',
          'Only when dependencies change',
          'Only on unmount',
        ],
        correctOptionIndex: 2,
        difficulty: 'medium',
        createdBy: 'manual-teacher',
      })
      .expect(201);

    const body = res.body as AssessmentQuestion;

    expect(body).toMatchObject({
      nodeId,
      prompt: 'When does useEffect run?',
      status: 'approved',
      difficulty: 'medium',
      createdBy: 'manual-teacher',
      approvedBy: 'manual-teacher',
    });
    expect(body.options).toHaveLength(4);
    expect(body.correctOptionIndex).toBe(2);
  });

  it('POST /nodes/:nodeId/assessments/:questionId/approve 应该把草稿题设为已审批', async () => {
    const nodeId = 'test-node-id';
    const generateRes = await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/generate`)
      .send({
        nodeTitle: 'React Hooks',
        nodeDescription: 'Understand effect, state, and dependency updates.',
        difficulty: 'medium',
        count: 1,
        createdBy: 'test-teacher',
      })
      .expect(201);
    const generated = generateRes.body as AssessmentGenerationResult;
    const questionId = generated.questions[0]?.id;
    expect(questionId).toBeDefined();

    const approveRes = await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/${questionId}/approve`)
      .send({})
      .expect(201);
    const body = approveRes.body as AssessmentQuestion;

    expect(body.status).toBe('approved');
    expect(body.approvedBy).toBe('teacher-1');
  });

  it('POST /nodes/:nodeId/assessments/answer 对草稿题应返回 400', async () => {
    const nodeId = 'test-node-id';
    const generateRes = await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/generate`)
      .send({
        nodeTitle: 'React Hooks',
        difficulty: 'medium',
        count: 1,
        createdBy: 'test-teacher',
      })
      .expect(201);
    const generated = generateRes.body as AssessmentGenerationResult;
    const draftQuestionId = generated.questions[0]?.id;
    expect(draftQuestionId).toBeDefined();

    await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/answer`)
      .send({
        questionId: draftQuestionId,
        selectedOptionIndex: 0,
        userId: 'demo-user',
      })
      .expect(400);
  });

  it('POST /nodes/:nodeId/assessments/answer 应该返回判题结果', async () => {
    const nodeId = 'test-node-id';

    const manualRes = await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/manual`)
      .send({
        prompt: 'When does useEffect run?',
        options: [
          'After every render',
          'Only on mount',
          'Only when dependencies change',
          'Only on unmount',
        ],
        correctOptionIndex: 2,
        difficulty: 'medium',
        createdBy: 'manual-teacher',
      })
      .expect(201);
    const manualBody = manualRes.body as { id: string };

    const res = await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/answer`)
      .send({
        questionId: manualBody.id,
        selectedOptionIndex: 2,
        userId: 'demo-user',
      })
      .expect(201);
    const body = res.body as AssessmentAnswerResult;

    expect(body).toMatchObject({
      isCorrect: true,
      correctOptionIndex: 2,
      nextAction: 'unlock',
      nodeStatus: 'mastered',
    });
    expect(Array.isArray(body.unlockedNodeIds)).toBe(true);
  });

  it('POST /nodes/:nodeId/assessments/generate 支持自定义 AI 失败备用题数量', async () => {
    const nodeId = 'test-node-id';

    const res = await request(app.getHttpServer())
      .post(`/nodes/${nodeId}/assessments/generate`)
      .send({
        nodeTitle: 'React Hooks',
        difficulty: 'medium',
        count: 1,
        fallbackCount: 3,
        createdBy: 'test-teacher',
      })
      .expect(201);
    const body = res.body as AssessmentGenerationResult;

    expect(body.generationMode).toBe('mock');
    expect(body.questions).toHaveLength(3);
  });
});
