import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { learnerCode } from './learner-code';
import type { CourseUpdate } from './course-input';
import { captureGraph } from '../tree/snapshots';
import { inspect, materialSchema } from '../design/document';
import { readLive } from '../design/live';
import {
  asMetadata,
  lockGraph,
  graphAccess,
  canRead,
  publishedFor,
  bumpGraph,
} from '../tree/graph-state';
import { PrismaService } from '../prisma.service';
import type { AuthUser } from '../auth/auth.types';

type StudentPermissionView = {
  studentUserId: string;
  displayName: string;
  email: string;
  canEditOfficialTree: boolean;
};

@Injectable()
export class CourseService {
  constructor(private readonly prisma: PrismaService) {}

  private isTeacher(user: AuthUser): boolean {
    return user.role === 'teacher';
  }

  private isStudent(user: AuthUser): boolean {
    return user.role === 'student';
  }

  private async ensureDatabaseReady() {
    if (await this.prisma.ensureReady(true)) {
      return;
    }

    throw new ServiceUnavailableException(
      'Database is unavailable. Please start PostgreSQL and verify DATABASE_URL.',
    );
  }

  async getOwnedCourseOrThrow(
    user: AuthUser,
    courseId: string,
    db: Pick<PrismaService, 'course'> = this.prisma,
  ) {
    if (!this.isTeacher(user)) {
      throw new ForbiddenException('Only teachers can manage this course.');
    }

    const course = await db.course.findUnique({
      where: { id: courseId },
      include: { officialTree: true },
    });

    if (!course) {
      throw new NotFoundException(`Course ${courseId} was not found.`);
    }

    if (course.ownerUserId !== user.userId) {
      throw new ForbiddenException('You can only manage your own courses.');
    }

    return course;
  }

  private async getStudentCourseExtras(user: AuthUser, courseId: string) {
    if (!this.isStudent(user)) {
      return {};
    }

    const [permission, personalTree] = await Promise.all([
      this.prisma.courseStudentPermission.findUnique({
        where: {
          courseId_studentUserId: {
            courseId,
            studentUserId: user.userId,
          },
        },
      }),
      this.prisma.tree.findFirst({
        where: {
          courseId,
          ownerUserId: user.userId,
          treeType: 'personal',
        },
        select: { id: true },
      }),
    ]);

    return {
      isEnrolled: !!permission,
      myGroupId: permission?.groupId ?? null,
      canEditOfficialTree: permission?.canEditOfficialTree ?? false,
      myPersonalTreeId: personalTree?.id ?? null,
    };
  }

  private async decorateCourseForUser<T extends { id: string }>(
    user: AuthUser,
    course: T,
  ) {
    return {
      ...course,
      ...(await this.getStudentCourseExtras(user, course.id)),
    };
  }

  async createCourse(
    user: AuthUser,
    params: {
      title: string;
      description?: string;
      audience?: 'open' | 'enrolled';
      studio?: boolean;
      timeZone?: string;
    },
  ) {
    await this.ensureDatabaseReady();

    if (!this.isTeacher(user)) {
      throw new ForbiddenException('Only teachers can create courses.');
    }

    return this.prisma.$transaction(async (tx) => {
      const tree = await tx.tree.create({
        data: {
          title: params.title,
          description: params.description,
          ownerUserId: user.userId,
          isPublic: false,
          treeType: 'official',
        },
      });

      const course = await tx.course.create({
        data: {
          title: params.title,
          description: params.description,
          ownerUserId: user.userId,
          officialTreeId: tree.id,
          status: 'draft',
          studio: params.studio ?? false,
          ...(params.timeZone ? { timeZone: params.timeZone } : {}),
          ...(params.audience ? { audience: params.audience } : {}),
        },
      });

      await tx.tree.update({
        where: { id: tree.id },
        data: { courseId: course.id },
      });

      return {
        ...course,
        officialTree: {
          id: tree.id,
          title: tree.title,
          description: tree.description,
          isPublic: tree.isPublic,
          treeType: tree.treeType,
        },
      };
    });
  }

  async listCourses(user: AuthUser) {
    await this.ensureDatabaseReady();

    if (this.isTeacher(user)) {
      const courses = await this.prisma.course.findMany({
        where: { ownerUserId: user.userId },
        include: {
          design: { select: { id: true } },
          _count: { select: { studentPermissions: true, groups: true } },
          officialTree: {
            select: {
              id: true,
              title: true,
              description: true,
              isPublic: true,
              treeType: true,
              revision: true,
              _count: { select: { nodes: { where: { archivedAt: null } } } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      return courses.map(({ design, ...c }) => ({ ...c, hasDraft: !!design }));
    }

    const courses = await this.prisma.course.findMany({
      where: publishedFor(user.userId),
      include: {
        owner: { select: { id: true, displayName: true } },
        officialTree: {
          select: {
            id: true,
            title: true,
            description: true,
            isPublic: true,
            treeType: true,
          },
        },
        studentPermissions: {
          where: { studentUserId: user.userId },
          select: {
            canEditOfficialTree: true,
            group: { select: { id: true, name: true, targetDate: true } },
          },
        },
        trees: {
          where: { treeType: 'personal', ownerUserId: user.userId },
          select: { id: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return courses.map(({ studentPermissions, trees, ...course }) => ({
      ...course,
      canEditOfficialTree: studentPermissions[0]?.canEditOfficialTree ?? false,
      myPersonalTreeId: trees[0]?.id ?? null,
      isEnrolled: studentPermissions.length > 0,
      myGroup: studentPermissions[0]?.group ?? null,
    }));
  }

  async update(user: AuthUser, courseId: string, input: CourseUpdate) {
    const owned = await this.getOwnedCourseOrThrow(user, courseId);
    return this.prisma.$transaction(async (tx) => {
      await lockGraph(tx, owned.officialTreeId);
      const latest = await tx.course.findUnique({ where: { id: courseId } });
      if (!latest) throw new NotFoundException('Course not found.');
      if (
        input.expectedUpdatedAt &&
        latest.updatedAt.toISOString() !== input.expectedUpdatedAt
      )
        throw new ConflictException('Course changed. Reload before saving.');
      const details = {
        title: input.title,
        ...(input.description === undefined
          ? {}
          : { description: input.description.trim() || null }),
      };
      await tx.tree.update({
        where: { id: owned.officialTreeId },
        data: { ...details, revision: { increment: 1 } },
      });
      return tx.course.update({
        where: { id: courseId },
        data: {
          ...details,
          audience: input.audience,
          ...(input.timeZone ? { timeZone: input.timeZone } : {}),
          updatedAt: new Date(
            Math.max(Date.now(), latest.updatedAt.getTime() + 1),
          ),
        },
        include: { officialTree: true },
      });
    });
  }

  async setStatus(user: AuthUser, courseId: string, status: string) {
    if (!['draft', 'published', 'archived'].includes(status))
      throw new BadRequestException('Invalid course status.');
    const course = await this.getOwnedCourseOrThrow(user, courseId);
    return this.prisma.$transaction(async (tx) => {
      await lockGraph(tx, course.officialTreeId);
      const latest = await tx.course.findUnique({
        where: { id: courseId },
        include: { officialTree: true, design: { select: { id: true } } },
      });
      if (!latest) throw new NotFoundException('Course not found.');
      if (status === 'published' && latest.status !== 'published') {
        if (latest.design)
          throw new ConflictException(
            '请在课程设计中检查并发布草稿。 · Review the saved design before publication.',
          );
        const current = await readLive(tx, latest.officialTree, 'status');
        if (
          current.pending.length ||
          inspect(current.document, current.document).some(
            (i) => i.level === 'error',
          )
        )
          throw new BadRequestException(
            '请先补齐课节并处理发布检查。 · A non-empty, reviewed course is required.',
          );
        await captureGraph(
          tx,
          course.officialTreeId,
          user.userId,
          'Published · ' + new Date().toISOString().slice(0, 10),
          latest.officialTree.revision,
          false,
          latest.officialTree.syllabus,
        );
      }
      await tx.tree.update({
        where: { id: course.officialTreeId },
        data: {
          isPublic: status === 'published',
          revision: { increment: 1 },
          contentRevision: { increment: 1 },
        },
      });
      return tx.course.update({
        where: { id: courseId },
        data: { status },
        include: { officialTree: true },
      });
    });
  }

  async getCourse(user: AuthUser, courseId: string) {
    await this.ensureDatabaseReady();

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        owner: {
          select: {
            id: true,
            displayName: true,
          },
        },
        officialTree: {
          select: {
            id: true,
            title: true,
            description: true,
            isPublic: true,
            treeType: true,
          },
        },
      },
    });

    if (!course) {
      throw new NotFoundException(`Course ${courseId} was not found.`);
    }

    const isOwner = course.ownerUserId === user.userId;
    const isVisibleToStudents =
      course.status === 'published' && course.officialTree.isPublic;

    if (!isOwner && !(this.isStudent(user) && isVisibleToStudents)) {
      throw new ForbiddenException('You do not have access to this course.');
    }

    const result = await this.decorateCourseForUser(user, course);
    if (!isOwner && course.audience === 'enrolled' && !result.isEnrolled)
      throw new ForbiddenException('Enrollment is required.');
    return result;
  }

  async deleteCourse(user: AuthUser, courseId: string) {
    await this.ensureDatabaseReady();

    const course = await this.getOwnedCourseOrThrow(user, courseId);
    return this.prisma.$transaction(async (tx) => {
      // Lock membership first (fork uses the same lock), then all personal
      // trees. Otherwise a last-minute completion could be deleted by cascade.
      await lockGraph(tx, course.officialTreeId);
      const trees = await tx.tree.findMany({
        where: { courseId },
        select: { id: true },
        orderBy: { id: 'asc' },
      });
      const deletedTreeIds = Array.from(
        new Set([course.officialTreeId, ...trees.map((t) => t.id)]),
      );
      for (const id of deletedTreeIds.slice(1)) await lockGraph(tx, id);
      const node = { treeId: { in: deletedTreeIds } };
      if (
        (await tx.assessmentAttempt.findFirst({
          where: { node },
          select: { id: true },
        })) ||
        // Project work may be the first evidence in a lesson without prerequisites.
        // Probe only for existence, including archived lessons and closed tasks.
        (await tx.node.findFirst({
          where: {
            ...node,
            OR: [
              { projectDrafts: { some: {} } },
              { submissions: { some: {} } },
            ],
          },
          select: { id: true },
        })) ||
        (await tx.studyGoal.findFirst({
          where: { treeId: { in: deletedTreeIds } },
          select: { userId: true },
        })) ||
        (await tx.lessonStudy.findFirst({
          where: {
            node,
            OR: [
              { bookmarked: true },
              { note: { not: '' } },
              { checkRevision: { gt: 0 } },
            ],
          },
          select: { userId: true },
        })) ||
        (await tx.tree.findFirst({
          where: { courseId, treeType: 'personal', revision: { gt: 0 } },
          select: { id: true },
        })) ||
        (await tx.learningCompletion.findFirst({
          where: { node },
          select: { userId: true },
        }))
      ) {
        throw new ConflictException(
          'Learning history exists. Archive this course instead.',
        );
      }
      if (deletedTreeIds.length > 0) {
        await tx.document.deleteMany({
          where: {
            name: {
              in: deletedTreeIds.flatMap((id) => [
                `tree:${id}`,
                `updates:${id}`,
              ]),
            },
          },
        });
      }

      await tx.course.delete({
        where: { id: courseId },
      });
      return { deletedCourseId: courseId, deletedTreeIds };
    });
  }

  async getMyBranch(user: AuthUser, courseId: string) {
    await this.ensureDatabaseReady();

    if (!this.isStudent(user)) {
      throw new ForbiddenException('Only students have personal branches.');
    }

    // The private copy remains the learner's own work after the course closes.
    const personalTree = await this.prisma.tree.findFirst({
      where: {
        courseId,
        ownerUserId: user.userId,
        treeType: 'personal',
      },
    });

    if (!personalTree) {
      await this.getCourse(user, courseId);
      throw new NotFoundException(
        `Personal branch for course ${courseId} was not found.`,
      );
    }

    return personalTree;
  }

  async forkCourse(user: AuthUser, courseId: string) {
    if (!this.isStudent(user))
      throw new ForbiddenException('Only students can create personal plans.');
    const course = await this.getCourse(user, courseId);
    return this.prisma.$transaction(
      async (tx) => {
        await lockGraph(tx, course.officialTreeId);
        const source = await tx.tree.findUnique({
          where: { id: course.officialTreeId },
          include: {
            nodes: { where: { archivedAt: null } },
            edges: true,
            ...graphAccess(user.userId),
          },
        });
        if (
          !source ||
          !canRead(user, source) ||
          source.course?.status !== 'published'
        )
          throw new NotFoundException('Course unavailable.');
        const existing = await tx.tree.findFirst({
          where: { courseId, ownerUserId: user.userId, treeType: 'personal' },
        });
        if (existing) return existing;
        const personal = await tx.tree.create({
          data: {
            title: `${course.title} · ${user.displayName}`,
            description: course.description,
            ownerUserId: user.userId,
            isPublic: false,
            treeType: 'personal',
            courseId,
            parentTreeId: source.id,
          },
        });
        const ids = new Map<string, string>();
        for (const n of source.nodes) {
          const metadata = { ...asMetadata(n.metadata) };
          delete metadata.status;
          // Personal paths copy the reading and checklist only. Graded questions
          // and earned credit stay on the official course.
          const material = materialSchema.safeParse(metadata.lesson);
          if (material.success)
            metadata.lesson = { ...material.data, type: 'self' };
          const copy = await tx.node.create({
            data: {
              title: n.title,
              treeId: personal.id,
              metadata: { ...metadata, sourceNodeId: n.id },
            },
          });
          ids.set(n.id, copy.id);
        }
        if (source.edges.length)
          await tx.edge.createMany({
            data: source.edges.map((e) => ({
              treeId: personal.id,
              sourceNodeId: ids.get(e.sourceNodeId)!,
              targetNodeId: ids.get(e.targetNodeId)!,
            })),
          });
        return personal;
      },
      { timeout: 15000 },
    );
  }

  async listStudentPermissions(
    user: AuthUser,
    courseId: string,
  ): Promise<StudentPermissionView[]> {
    await this.ensureDatabaseReady();
    await this.getOwnedCourseOrThrow(user, courseId);

    // A course roster is an explicit membership list. Do not return the
    // directory of students registered to other courses.
    const rows = await this.prisma.courseStudentPermission.findMany({
      where: { courseId },
      orderBy: { student: { displayName: 'asc' } },
      select: {
        studentUserId: true,
        canEditOfficialTree: true,
        groupId: true,
        rosterName: true,
        student: { select: { displayName: true, email: true } },
      },
    });
    return rows.map(({ student, ...row }) => ({
      ...row,
      ...student,
      displayName: row.rosterName ?? student.displayName,
      code: learnerCode(courseId, row.studentUserId),
    }));
  }

  async setOfficialEditPermission(
    user: AuthUser,
    courseId: string,
    studentUserId: string,
    canEditOfficialTree: boolean,
  ): Promise<StudentPermissionView> {
    await this.ensureDatabaseReady();
    const course = await this.getOwnedCourseOrThrow(user, courseId);

    const student = await this.prisma.user.findFirst({
      where: { id: studentUserId, role: 'student' },
      select: {
        id: true,
        displayName: true,
        email: true,
      },
    });

    if (!student) {
      throw new NotFoundException(`Student ${studentUserId} was not found.`);
    }

    const permission = await this.prisma.$transaction(async (tx) => {
      await lockGraph(tx, course.officialTreeId);
      const key = { courseId, studentUserId };
      const where = { courseId_studentUserId: key };
      if (!canEditOfficialTree) {
        await tx.courseStudentPermission.updateMany({
          where: key,
          data: { canEditOfficialTree: false },
        });
        await bumpGraph(tx, course.officialTreeId, false);
        return { canEditOfficialTree: false };
      }
      // A stale permission toggle must not re-enroll someone just removed
      // from a private class. Only explicit enrollment creates those rows.
      const latest = await tx.course.findUnique({
        where: { id: courseId },
        select: { audience: true },
      });
      if (!latest) throw new NotFoundException('Course not found.');
      if (latest.audience === 'enrolled') {
        const result = await tx.courseStudentPermission.updateMany({
          where: key,
          data: { canEditOfficialTree: true },
        });
        if (!result.count)
          throw new ConflictException(
            'Enroll this student before granting access.',
          );
        await bumpGraph(tx, course.officialTreeId, false);
        return { canEditOfficialTree: true };
      }
      const saved = await tx.courseStudentPermission.upsert({
        where,
        update: { canEditOfficialTree },
        create: { ...key, canEditOfficialTree },
      });
      await bumpGraph(tx, course.officialTreeId, false);
      return saved;
    });

    return {
      studentUserId: student.id,
      displayName: student.displayName,
      email: student.email,
      canEditOfficialTree: permission.canEditOfficialTree,
    };
  }
}
