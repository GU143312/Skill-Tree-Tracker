import { ConflictException, ForbiddenException } from '@nestjs/common';
import { AssessmentService } from './assessment.service';
import { DraftGenerator } from './draft-generator';
import { normalizeDependencies } from './dependencies';

const teacher = {
  userId: 't1',
  role: 'teacher' as const,
  email: 't@example.test',
  displayName: 'Teacher',
};
const node = {
  id: 'n',
  title: 'Lesson',
  treeId: 'tree',
  quizVersion: 3,
  pendingVersion: null,
  editRevision: 0,
  tree: { id: 'tree', treeType: 'official', ownerUserId: 't1', isPublic: true },
};
const params = {
  nodeId: 'n',
  nodeTitle: 'Lesson',
  createdBy: 't1',
  count: 1,
  requestId: 'req-1',
};
function harness() {
  const tx = {
    $executeRaw: jest.fn(),
    node: { findUnique: jest.fn().mockResolvedValue(node), update: jest.fn() },
    tree: { update: jest.fn() },
    assessmentAttempt: { deleteMany: jest.fn() },
    learningCompletion: {
      aggregate: jest.fn().mockResolvedValue({ _max: { version: null } }),
    },
    assessmentQuestion: {
      aggregate: jest.fn().mockResolvedValue({ _max: { version: 3 } }),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn(),
      createManyAndReturn: jest.fn().mockResolvedValue([
        {
          ...params,
          version: 4,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]),
    },
  };
  const prisma = {
    ...tx,
    $transaction: jest.fn((run: (conn: typeof tx) => Promise<unknown>) =>
      run(tx),
    ),
  };
  return { service: new AssessmentService(prisma as never), tx, prisma };
}
describe('Versioned assessments', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = '';
    process.env.GEMINI_API_KEY = '';
  });
  afterEach(() => jest.restoreAllMocks());
  it('stages a regeneration without touching previous questions, attempts or the published pointer', async () => {
    const { service, tx } = harness();
    const result = await service.regenerateQuestions(teacher, params);
    expect(result.questions[0]).toMatchObject({ pending: true, version: 4 });
    expect(tx.assessmentAttempt.deleteMany).not.toHaveBeenCalled();
    expect(tx.assessmentQuestion.deleteMany).not.toHaveBeenCalled();
    expect(tx.node.update).toHaveBeenCalledWith({
      where: { id: 'n' },
      data: { pendingVersion: 4, keepMastery: false },
    });
  });
  it('does not start a transaction if generation fails', async () => {
    const { service, prisma } = harness();
    jest
      .spyOn(DraftGenerator.prototype, 'generateQuestions')
      .mockRejectedValueOnce(new Error('Interrupted generation'));
    await expect(service.regenerateQuestions(teacher, params)).rejects.toThrow(
      'Interrupted generation',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.assessmentQuestion.deleteMany).not.toHaveBeenCalled();
    expect(prisma.assessmentAttempt.deleteMany).not.toHaveBeenCalled();
  });
  it('does not change the version on a failed batch insert', async () => {
    const { service, tx } = harness();
    tx.assessmentQuestion.createManyAndReturn.mockRejectedValueOnce(
      new Error('Insert failed'),
    );
    await expect(service.regenerateQuestions(teacher, params)).rejects.toThrow(
      'Insert failed',
    );
    expect(tx.node.update).not.toHaveBeenCalled();
    expect(tx.assessmentQuestion.deleteMany).not.toHaveBeenCalled();
  });
  it('ignores an obsolete edition or a different course author', async () => {
    const { service, tx } = harness();
    await expect(
      service.generateQuestions(teacher, { ...params, expectedVersion: 1 }),
    ).rejects.toThrow(ConflictException);
    await expect(
      service.generateQuestions({ ...teacher, userId: 'other' }, params),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.assessmentQuestion.createManyAndReturn).not.toHaveBeenCalled();
  });
  it('preserves parallel prerequisites instead of forcing a linear curriculum', () => {
    const nodes = ['a', 'b', 'c'].map((id) => ({
      id,
      title: id,
      description: id,
    }));
    const edges = [
      { sourceId: 'a', targetId: 'b' },
      { sourceId: 'a', targetId: 'c' },
    ];
    expect(normalizeDependencies(nodes, edges, 2)).toEqual(edges);
    const reverse = [
      { sourceId: 'c', targetId: 'b' },
      { sourceId: 'b', targetId: 'a' },
    ];
    expect(normalizeDependencies(nodes, [...reverse, ...edges], 3)).toEqual([
      ...reverse,
      { sourceId: 'c', targetId: 'a' },
    ]);
  });
});
