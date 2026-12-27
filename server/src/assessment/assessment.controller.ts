import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ZodType } from 'zod';
import {
  answerBodySchema,
  editDraftSchema,
  approveSchema,
  generateAssessmentBodySchema,
  generateSkillTreeBodySchema,
  manualAssessmentBodySchema,
  manualBatchBodySchema,
} from './assessment.schema';
import { AssessmentService } from './assessment.service';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';

function parse<T>(schema: ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new BadRequestException(
      result.error.issues.map((i) =>
        i.path[0] === 'questions' && typeof i.path[1] === 'number'
          ? 'Question ' + (i.path[1] + 1) + ': ' + i.message
          : i.message,
      ),
    );
  return result.data;
}

function teacher(req: AuthenticatedRequest) {
  if (req.user?.role !== 'teacher')
    throw new ForbiddenException('Only teachers can manage assessments.');
  return req.user;
}

@Controller()
@UseGuards(AuthGuard)
export class AssessmentController {
  constructor(private readonly assessmentService: AssessmentService) {}

  @Get('nodes/:nodeId/assessments')
  listQuestions(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
  ) {
    return this.assessmentService.listQuestionsForNode(req.user!, nodeId);
  }

  @Get('nodes/:nodeId/assessments/history')
  history(@Req() req: AuthenticatedRequest, @Param('nodeId') nodeId: string) {
    return this.assessmentService.history(teacher(req), nodeId);
  }

  @Post('nodes/:nodeId/assessments/generate')
  async generateForNode(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ) {
    const user = teacher(req);
    return this.assessmentService.generateQuestions(user, {
      ...parse(generateAssessmentBodySchema, body),
      nodeId,
      createdBy: user.userId,
    });
  }

  @Post('nodes/:nodeId/assessments/regenerate')
  async regenerateForNode(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ) {
    const user = teacher(req);
    return this.assessmentService.regenerateQuestions(user, {
      ...parse(generateAssessmentBodySchema, body),
      nodeId,
      createdBy: user.userId,
    });
  }

  @Delete('nodes/:nodeId/assessments/draft/:version')
  discard(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Param('version') version: string,
  ) {
    return this.assessmentService.discard(
      teacher(req),
      nodeId,
      Number(version),
    );
  }

  @Post('nodes/:nodeId/assessments/manual')
  async createManualForNode(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ) {
    const user = teacher(req);
    const data = parse(manualAssessmentBodySchema, body);
    const [question] = await this.assessmentService.manualBatch(
      user,
      nodeId,
      [
        {
          prompt: data.prompt,
          hint: data.hint,
          explanation: data.explanation,
          options: data.options,
          correctOptionIndex: data.correctOptionIndex,
          difficulty: data.difficulty ?? 'medium',
        },
      ],
      data,
      'single',
    );
    return question;
  }

  @Post('nodes/:nodeId/assessments/manual/batch')
  batch(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ) {
    const user = teacher(req);
    const data = parse(manualBatchBodySchema, body);
    return this.assessmentService.manualBatch(
      user,
      nodeId,
      data.questions,
      data,
    );
  }

  @Patch('nodes/:nodeId/assessments/:questionId')
  reviseQuestion(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Param('questionId') questionId: string,
    @Body() body: unknown,
  ) {
    return this.assessmentService.reviseQuestion(
      teacher(req),
      nodeId,
      questionId,
      parse(editDraftSchema, body),
    );
  }
  @Post('nodes/:nodeId/assessments/:questionId/approve')
  approveQuestion(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Param('questionId') questionId: string,
    @Body() body?: unknown,
  ) {
    return this.assessmentService.approveQuestion(
      teacher(req),
      nodeId,
      questionId,
      parse(approveSchema, body ?? {}).expectedUpdatedAt,
    );
  }

  @Post('nodes/:nodeId/assessments/practice')
  practice(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ) {
    const { questionId, selectedOptionIndex } = parse(answerBodySchema, body);
    return this.assessmentService.evaluateAnswer(
      req.user!,
      { nodeId, questionId, selectedOptionIndex },
      true,
    );
  }

  @Post('nodes/:nodeId/assessments/answer')
  answer(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') nodeId: string,
    @Body() body: unknown,
  ) {
    const { questionId, selectedOptionIndex, requestId } = parse(
      answerBodySchema,
      body,
    );
    return this.assessmentService.evaluateAnswer(req.user!, {
      nodeId,
      questionId,
      selectedOptionIndex,
      requestId,
    });
  }

  @Post('skill-trees/generate')
  async generateSkillTree(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const user = teacher(req);
    return this.assessmentService.generateSkillTreeDraft({
      ...parse(generateSkillTreeBodySchema, body),
      createdBy: user.userId,
    });
  }
}
