import {
  BadRequestException,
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

type CreateCourseBody = {
  title?: string;
  description?: string;
};

type OfficialEditBody = {
  canEditOfficialTree?: boolean;
};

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
    @Body() body: { status: string },
  ) {
    return this.courseService.setStatus(req.user!, id, body.status);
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
    @Body() body: OfficialEditBody,
  ) {
    return this.courseService.setOfficialEditPermission(
      req.user!,
      courseId,
      studentId,
      body.canEditOfficialTree === true,
    );
  }

  @Post()
  async createCourse(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateCourseBody,
  ) {
    const title = body.title?.trim();
    if (!title) {
      throw new BadRequestException('Course title is required.');
    }

    return this.courseService.createCourse(req.user!, {
      title,
      description: body.description?.trim() || undefined,
    });
  }
}
