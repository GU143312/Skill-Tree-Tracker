import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { CourseService } from './course.service';

import {
  courseInput,
  updateInput,
  statusInput,
  accessInput,
  parse,
} from './course-input';

@Controller('courses')
@UseGuards(AuthGuard)
export class CourseController {
  constructor(private readonly courseService: CourseService) {}

  @Get()
  async listCourses(@Req() req: AuthenticatedRequest) {
    return this.courseService.listCourses(req.user!);
  }

  @Get(':courseId')
  async getCourse(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') courseId: string,
  ) {
    return this.courseService.getCourse(req.user!, courseId);
  }

  @Patch(':courseId/status')
  status(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') id: string,
    @Body() body: unknown,
  ) {
    return this.courseService.setStatus(
      req.user!,
      id,
      parse(statusInput, body).status,
    );
  }

  @Delete(':courseId')
  async deleteCourse(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') courseId: string,
  ) {
    return this.courseService.deleteCourse(req.user!, courseId);
  }

  @Post(':courseId/fork')
  async forkCourse(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') courseId: string,
  ) {
    return this.courseService.forkCourse(req.user!, courseId);
  }

  @Get(':courseId/my-branch')
  async getMyBranch(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') courseId: string,
  ) {
    return this.courseService.getMyBranch(req.user!, courseId);
  }

  @Get(':courseId/students')
  async listStudentPermissions(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') courseId: string,
  ) {
    return this.courseService.listStudentPermissions(req.user!, courseId);
  }

  @Patch(':courseId/students/:studentId/official-edit')
  async setOfficialEditPermission(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') courseId: string,
    @Param('studentId') studentId: string,
    @Body() body: unknown,
  ) {
    return this.courseService.setOfficialEditPermission(
      req.user!,
      courseId,
      studentId,
      parse(accessInput, body).canEditOfficialTree,
    );
  }

  @Patch(':courseId')
  update(
    @Req() req: AuthenticatedRequest,
    @Param('courseId') id: string,
    @Body() body: unknown,
  ) {
    return this.courseService.update(req.user!, id, parse(updateInput, body));
  }

  @Post()
  createCourse(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.courseService.createCourse(req.user!, parse(courseInput, body));
  }
}
