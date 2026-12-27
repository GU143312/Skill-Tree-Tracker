import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma.service';
import { bumpGraph, lockGraph } from '../tree/graph-state';
import { CourseService } from './course.service';
import type { Enrollment, GroupInput } from './course-input';

@Injectable()
export class RosterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courses: CourseService,
  ) {}

  private async edit<T>(
    user: AuthUser,
    courseId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    const course = await this.courses.getOwnedCourseOrThrow(user, courseId);
    return this.prisma.$transaction(async (tx) => {
      await lockGraph(tx, course.officialTreeId);
      const result = await work(tx);
      await bumpGraph(tx, course.officialTreeId, false);
      return result;
    });
  }
  private async group(
    tx: Prisma.TransactionClient,
    courseId: string,
    id: string,
  ) {
    const group = await tx.courseGroup.findFirst({ where: { id, courseId } });
    if (!group) throw new NotFoundException('Class not found in this course.');
    return group;
  }
  saveGroup(user: AuthUser, courseId: string, input: GroupInput, id?: string) {
    return this.edit(user, courseId, async (tx) => {
      if (id) await this.group(tx, courseId, id);
      // Compare literal names. Case-insensitive pattern matching treats the
      // underscore and percent characters as wildcards in PostgreSQL.
      const [existing] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "CourseGroup"
        WHERE "courseId" = ${courseId} AND lower(name) = lower(${input.name})
          AND id <> ${id ?? ''}
        LIMIT 1`;
      if (existing)
        throw new ConflictException('A class with this name already exists.');
      const data = {
        name: input.name,
        ...(input.targetDate === undefined
          ? {}
          : {
              targetDate: input.targetDate
                ? new Date(input.targetDate + 'T00:00:00.000Z')
                : null,
            }),
      };
      return id
        ? tx.courseGroup.update({ where: { id }, data })
        : tx.courseGroup.create({ data: { ...data, courseId } });
    });
  }
  deleteGroup(user: AuthUser, courseId: string, id: string) {
    return this.edit(user, courseId, async (tx) => {
      await this.group(tx, courseId, id);
      // The FK sets members' group to null. Enrollment and grades remain intact.
      return tx.courseGroup.delete({ where: { id }, select: { id: true } });
    });
  }
  enroll(user: AuthUser, courseId: string, input: Enrollment) {
    return this.edit(user, courseId, async (tx) => {
      if (input.groupId) await this.group(tx, courseId, input.groupId);
      const learner = await tx.user.findFirst({
        where: { email: input.email.toLowerCase(), role: 'student' },
        select: { id: true },
      });
      if (!learner)
        throw new NotFoundException(
          'No registered student matches this email.',
        );
      const key = { courseId, studentUserId: learner.id };
      return tx.courseStudentPermission.upsert({
        where: { courseId_studentUserId: key },
        create: { ...key, groupId: input.groupId ?? null },
        update: input.groupId === undefined ? {} : { groupId: input.groupId },
      });
    });
  }
  rename(
    user: AuthUser,
    courseId: string,
    studentUserId: string,
    input: { name: string; expected: string | null },
  ) {
    return this.edit(user, courseId, async (tx) => {
      const rosterName = input.name || null;
      const changed = await tx.courseStudentPermission.updateMany({
        where: { courseId, studentUserId, rosterName: input.expected },
        data: { rosterName },
      });
      if (!changed.count)
        throw new ConflictException(
          '课程名单已更新，请刷新。 · The roster changed. Please refresh.',
        );
      return { studentUserId, rosterName };
    });
  }
  assign(
    user: AuthUser,
    courseId: string,
    studentUserId: string,
    groupId: string | null,
  ) {
    return this.edit(user, courseId, async (tx) => {
      if (groupId) await this.group(tx, courseId, groupId);
      const key = { courseId, studentUserId };
      const result = await tx.courseStudentPermission.updateMany({
        where: key,
        data: { groupId },
      });
      if (!result.count)
        throw new NotFoundException('Student is not on this roster.');
      return { ...key, groupId };
    });
  }
  remove(user: AuthUser, courseId: string, studentUserId: string) {
    return this.edit(user, courseId, async (tx) => {
      const result = await tx.courseStudentPermission.deleteMany({
        where: { courseId, studentUserId },
      });
      if (!result.count)
        throw new NotFoundException('Student is not on this roster.');
      return { studentUserId };
    });
  }
}
