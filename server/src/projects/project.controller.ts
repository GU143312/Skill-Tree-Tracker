import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { parse } from '../courses/course-input';
import { draftInput, queueInput, reviewInput, submitInput } from './brief';
import { ProjectService } from './project.service';

@Controller('courses/:courseId/project')
@UseGuards(AuthGuard)
export class ProjectController {
  constructor(private readonly projects: ProjectService) {}
  @Get('mine')
  mine(@Req() req: AuthenticatedRequest, @Param('courseId') id: string) {
    return this.projects.mine(req.user!, id);
  }
  @Patch('draft')
  draft(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') id: string,
    @Body() body: unknown,
  ) {
    return this.projects.save(req.user!, id, parse(draftInput, body));
  }
  @Post('submissions')
  submit(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') id: string,
    @Body() body: unknown,
  ) {
    return this.projects.submit(req.user!, id, parse(submitInput, body));
  }
  @Get('queue')
  queue(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') id: string,
    @Query() query: unknown,
  ) {
    return this.projects.queue(req.user!, id, parse(queueInput, query));
  }
  @Get('submissions/:submissionId')
  history(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') id: string,
    @Param('submissionId') submissionId: string,
  ) {
    return this.projects.history(req.user!, id, submissionId);
  }
  @Post('submissions/:submissionId/review')
  review(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') id: string,
    @Param('submissionId') submissionId: string,
    @Body() body: unknown,
  ) {
    return this.projects.review(
      req.user!,
      id,
      submissionId,
      parse(reviewInput, body),
    );
  }
}
