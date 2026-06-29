import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ZodError, ZodType } from 'zod';
import {
  answerBodySchema,
  generateAssessmentBodySchema,
  generateSkillTreeBodySchema,
  manualAssessmentBodySchema,
} from './assessment.schema';
import { AssessmentService } from './assessment.service';
import type {
  AssessmentAnswerResult,
  AssessmentGenerationResult,
  AssessmentQuestion,
  SkillTreeDraft,
} from './assessment.types';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';

function parseOrThrow<T>(schema: ZodType<T>, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new BadRequestException(error.flatten());
    }
    throw error;
  }
}

@Controller()
@UseGuards(AuthGuard)
export class AssessmentController {
  constructor(private readonly assessmentService: AssessmentService) {}

  private assertTeacher(req: AuthenticatedRequest) {
    if (req.user?.role !== 'teacher') {
      throw new UnauthorizedException('Only teachers can perform this action.');
    }
  }

  @Get('nodes/:nodeId/assessments')
  async listQuestions(
    @Param('nodeId') nodeId: string,
  ): Promise<AssessmentQuestion[]> {
    return this.assessmentService.listQuestionsForNode(nodeId);
  }

  @Post('nodes/:nodeId/assessments/generate')
  async generateForNode(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ): Promise<AssessmentGenerationResult> {
    this.assertTeacher(req);
    const parsedBody = parseOrThrow(generateAssessmentBodySchema, body);

    return this.assessmentService.generateQuestions({
      nodeId,
      nodeTitle: parsedBody.nodeTitle,
      nodeDescription: parsedBody.nodeDescription,
      tags: parsedBody.tags,
      difficulty: parsedBody.difficulty,
      count: parsedBody.count,
      fallbackCount: parsedBody.fallbackCount,
      createdBy: parsedBody.createdBy ?? 'mock-teacher',
      language: parsedBody.language ?? 'zh',
    });
  }

  @Post('nodes/:nodeId/assessments/regenerate')
  async regenerateForNode(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ): Promise<AssessmentGenerationResult> {
    this.assertTeacher(req);
    const parsedBody = parseOrThrow(generateAssessmentBodySchema, body);

    return this.assessmentService.regenerateQuestions({
      nodeId,
      nodeTitle: parsedBody.nodeTitle,
      nodeDescription: parsedBody.nodeDescription,
      tags: parsedBody.tags,
      difficulty: parsedBody.difficulty,
      count: parsedBody.count,
      fallbackCount: parsedBody.fallbackCount,
      createdBy: parsedBody.createdBy ?? 'mock-teacher',
      language: parsedBody.language ?? 'zh',
    });
  }

  @Post('nodes/:nodeId/assessments/manual')
  async createManualForNode(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ): Promise<AssessmentQuestion> {
    this.assertTeacher(req);
    const parsedBody = parseOrThrow(manualAssessmentBodySchema, body);

    return this.assessmentService.createManualQuestion({
      nodeId,
      prompt: parsedBody.prompt,
      options: parsedBody.options,
      correctOptionIndex: parsedBody.correctOptionIndex,
      difficulty: parsedBody.difficulty ?? 'medium',
      createdBy: parsedBody.createdBy ?? 'manual-teacher',
    });
  }

  @Post('nodes/:nodeId/assessments/:questionId/approve')
  async approveQuestion(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Param('questionId') questionId: string,
  ): Promise<AssessmentQuestion> {
    this.assertTeacher(req);

    return this.assessmentService.approveQuestion({
      nodeId,
      questionId,
      approvedBy: req.user?.userId ?? 'teacher-approver',
    });
  }

  @Post('nodes/:nodeId/assessments/answer')
  async answer(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ): Promise<AssessmentAnswerResult> {
    const parsedBody = parseOrThrow(answerBodySchema, body);

    return this.assessmentService.evaluateAnswer({
      questionId: parsedBody.questionId,
      nodeId,
      selectedOptionIndex: parsedBody.selectedOptionIndex,
      userId: parsedBody.userId ?? req.user?.userId ?? 'demo-user',
    });
  }

  @Post('skill-trees/generate')
  async generateSkillTree(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<SkillTreeDraft> {
    this.assertTeacher(req);
    const parsedBody = parseOrThrow(generateSkillTreeBodySchema, body);

    return this.assessmentService.generateSkillTreeDraft({
      topic: parsedBody.topic,
      difficulty: parsedBody.difficulty,
      durationWeeks: parsedBody.durationWeeks,
      targetNodeCount: parsedBody.targetNodeCount,
      targetEdgeCount: parsedBody.targetEdgeCount,
      extraConstraints: parsedBody.extraConstraints,
      createdBy: parsedBody.createdBy ?? 'course-teacher',
    });
  }
}
