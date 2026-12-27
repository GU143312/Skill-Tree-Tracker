import { ForbiddenException } from '@nestjs/common';
import { AssessmentController } from './assessment.controller';

describe('AssessmentController role boundaries', () => {
  const assessmentService = {
    listQuestionsForNode: jest.fn(),
    generateQuestions: jest.fn(),
    regenerateQuestions: jest.fn(),
    createManualQuestion: jest.fn(),
    approveQuestion: jest.fn(),
    evaluateAnswer: jest.fn(),
    generateSkillTreeDraft: jest.fn(),
  };

  let controller: AssessmentController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new AssessmentController(assessmentService as never);
  });

  it('allows teachers to generate node assessments', async () => {
    assessmentService.generateQuestions.mockResolvedValue({
      nodeId: 'node-1',
      questions: [],
      generationMode: 'mock',
    });

    await controller.generateForNode(
      { user: { role: 'teacher' } } as never,
      'node-1',
      {
        difficulty: 'medium',
        count: 1,
      },
    );

    expect(assessmentService.generateQuestions).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'teacher' }),
      expect.objectContaining({
        nodeId: 'node-1',
        difficulty: 'medium',
        count: 1,
      }),
    );
  });

  it('blocks students from generating node assessments', async () => {
    await expect(
      controller.generateForNode(
        { user: { role: 'student' } } as never,
        'node-1',
        {
          difficulty: 'medium',
          count: 1,
        },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows teachers to regenerate node assessments', async () => {
    assessmentService.regenerateQuestions.mockResolvedValue({
      nodeId: 'node-1',
      questions: [],
      generationMode: 'mock',
    });

    await controller.regenerateForNode(
      { user: { role: 'teacher' } } as never,
      'node-1',
      {
        difficulty: 'medium',
        count: 1,
      },
    );

    expect(assessmentService.regenerateQuestions).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'teacher' }),
      expect.objectContaining({
        nodeId: 'node-1',
        difficulty: 'medium',
        count: 1,
      }),
    );
  });

  it('allows teachers to generate skill tree drafts', async () => {
    assessmentService.generateSkillTreeDraft.mockResolvedValue({
      id: 'draft-1',
      topic: 'Data Science',
      difficulty: 'beginner',
      durationWeeks: 8,
      createdBy: 'teacher-1',
      nodes: [],
      edges: [],
      generationMode: 'mock',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await controller.generateSkillTree(
      {
        user: {
          role: 'teacher',
          userId: 'teacher-1',
        },
      } as never,
      {
        topic: 'Data Science',
        difficulty: 'beginner',
        durationWeeks: 8,
      },
    );

    expect(assessmentService.generateSkillTreeDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        topic: 'Data Science',
        createdBy: 'teacher-1',
      }),
    );
  });

  it('passes fallbackCount when teachers generate node assessments', async () => {
    assessmentService.generateQuestions.mockResolvedValue({
      nodeId: 'node-1',
      questions: [],
      generationMode: 'mock',
    });

    await controller.generateForNode(
      { user: { role: 'teacher' } } as never,
      'node-1',
      {
        difficulty: 'medium',
        count: 1,
        fallbackCount: 3,
      },
    );

    expect(assessmentService.generateQuestions).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'teacher' }),
      expect.objectContaining({
        nodeId: 'node-1',
        difficulty: 'medium',
        count: 1,
        fallbackCount: 3,
      }),
    );
  });
});
