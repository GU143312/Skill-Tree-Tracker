import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { asMetadata, lockGraph } from '../tree/graph-state';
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

  private async getOwnedCourseOrThrow(user: AuthUser, courseId: string) {
    if (!this.isTeacher(user)) {
      throw new ForbiddenException('Only teachers can manage this course.');
    }

    const course = await this.prisma.course.findUnique({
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
    params: { title: string; description?: string },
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
      return this.prisma.course.findMany({
        where: { ownerUserId: user.userId },
        include: {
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
        orderBy: { createdAt: 'desc' },
      });
    }

    const courses = await this.prisma.course.findMany({
      where: { status: 'published', officialTree: { isPublic: true } },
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
          select: { canEditOfficialTree: true },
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
    }));
  }

  async setStatus(user: AuthUser, courseId: string, status: string) {
    if (!['draft', 'published', 'archived'].includes(status))
      throw new BadRequestException('Invalid course status.');
    const course = await this.getOwnedCourseOrThrow(user, courseId);
    return this.prisma.$transaction(async (tx) => {
      await lockGraph(tx, course.officialTreeId);
      await tx.tree.update({
        where: { id: course.officialTreeId },
        data: { isPublic: status === 'published', revision: { increment: 1 } },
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
            email: true,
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

    return this.decorateCourseForUser(user, course);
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

    await this.getCourse(user, courseId);

    const personalTree = await this.prisma.tree.findFirst({
      where: {
        courseId,
        ownerUserId: user.userId,
        treeType: 'personal',
      },
    });

    if (!personalTree) {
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
            course: { select: { status: true } },
          },
        });
        if (!source?.isPublic || source.course?.status !== 'published')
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

    const [students, permissions] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: 'student' },
        select: {
          id: true,
          displayName: true,
          email: true,
        },
        orderBy: { displayName: 'asc' },
      }),
      this.prisma.courseStudentPermission.findMany({
        where: { courseId },
      }),
    ]);

    const permissionByStudent = new Map(
      permissions.map((permission) => [
        permission.studentUserId,
        permission.canEditOfficialTree,
      ]),
    );

    return students.map((student) => ({
      studentUserId: student.id,
      displayName: student.displayName,
      email: student.email,
      canEditOfficialTree: permissionByStudent.get(student.id) ?? false,
    }));
  }

  async setOfficialEditPermission(
    user: AuthUser,
    courseId: string,
    studentUserId: string,
    canEditOfficialTree: boolean,
  ): Promise<StudentPermissionView> {
    await this.ensureDatabaseReady();
    await this.getOwnedCourseOrThrow(user, courseId);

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

    const permission = await this.prisma.courseStudentPermission.upsert({
      where: {
        courseId_studentUserId: {
          courseId,
          studentUserId,
        },
      },
      update: { canEditOfficialTree },
      create: {
        courseId,
        studentUserId,
        canEditOfficialTree,
      },
    });

    return {
      studentUserId: student.id,
      displayName: student.displayName,
      email: student.email,
      canEditOfficialTree: permission.canEditOfficialTree,
    };
  }
}
