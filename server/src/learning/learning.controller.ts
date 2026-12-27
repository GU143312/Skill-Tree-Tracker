import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { parse } from '../courses/course-input';
import { LearningService } from './learning.service';

const edit = z
  .object({
    note: z.string().max(8000),
    bookmarked: z.boolean(),
    revision: z.number().int().nonnegative(),
  })
  .strict();
const goal = z.object({ nodeId: z.string().min(1).nullable() }).strict();
@Controller('learning')
@UseGuards(AuthGuard)
export class LearningController {
  constructor(private readonly learning: LearningService) {}
  @Get('overview')
  overview(@Req() req: AuthenticatedRequest) {
    return this.learning.overview(req.user!);
  }
  @Post('nodes/:nodeId/visit')
  visit(@Req() req: AuthenticatedRequest, @Param('nodeId') id: string) {
    return this.learning.study(req.user!, id);
  }
  @Patch('nodes/:nodeId')
  save(
    @Req() req: AuthenticatedRequest,
    @Param('nodeId') id: string,
    @Body() body: unknown,
  ) {
    return this.learning.study(req.user!, id, parse(edit, body));
  }
  @Patch('trees/:treeId/goal')
  setGoal(
    @Req() req: AuthenticatedRequest,
    @Param('treeId') id: string,
    @Body() body: unknown,
  ) {
    return this.learning.goal(req.user!, id, parse(goal, body).nodeId);
  }
}
