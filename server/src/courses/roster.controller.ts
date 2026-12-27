import {
  Controller,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { RosterService } from './roster.service';
import {
  parse,
  groupInput,
  enrollmentInput,
  assignmentInput,
  rosterNameInput,
} from './course-input';

@Controller('courses/:courseId')
@UseGuards(AuthGuard)
export class RosterController {
  constructor(private readonly roster: RosterService) {}
  @Post('groups')
  create(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') c: string,
    @Body() body: unknown,
  ) {
    return this.roster.saveGroup(req.user!, c, parse(groupInput, body));
  }
  @Patch('groups/:groupId')
  edit(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') c: string,
    @Param('groupId') id: string,
    @Body() body: unknown,
  ) {
    return this.roster.saveGroup(req.user!, c, parse(groupInput, body), id);
  }
  @Delete('groups/:groupId')
  deleteGroup(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') c: string,
    @Param('groupId') id: string,
  ) {
    return this.roster.deleteGroup(req.user!, c, id);
  }
  @Post('students')
  enroll(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') c: string,
    @Body() body: unknown,
  ) {
    return this.roster.enroll(req.user!, c, parse(enrollmentInput, body));
  }
  @Patch('students/:studentId/name')
  rename(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') c: string,
    @Param('studentId') id: string,
    @Body() body: unknown,
  ) {
    return this.roster.rename(req.user!, c, id, parse(rosterNameInput, body));
  }
  @Patch('students/:studentId/group')
  assign(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') c: string,
    @Param('studentId') id: string,
    @Body() body: unknown,
  ) {
    return this.roster.assign(
      req.user!,
      c,
      id,
      parse(assignmentInput, body).groupId,
    );
  }
  @Delete('students/:studentId')
  remove(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') c: string,
    @Param('studentId') id: string,
  ) {
    return this.roster.remove(req.user!, c, id);
  }
}
