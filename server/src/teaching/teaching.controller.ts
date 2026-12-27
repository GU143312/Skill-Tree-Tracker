import { Controller, Get, Req, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { TeachingService } from './teaching.service';

@Controller('courses/:courseId/analytics')
@UseGuards(AuthGuard)
export class TeachingController {
  constructor(private readonly teaching: TeachingService) {}
  @Get()
  report(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') id: string,
    @Query('groupId') groupId?: string,
    @Query('snapshotId') snapshotId?: string,
    @Query('week') week?: string,
  ) {
    return this.teaching.report(
      req.user!,
      id,
      groupId || undefined,
      snapshotId || undefined,
      week || undefined,
    );
  }
}
