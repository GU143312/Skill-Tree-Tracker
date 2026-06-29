import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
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
          isPublic: true,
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
      where: {
        officialTree: {
          isPublic: true,
        },
      },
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
      orderBy: { createdAt: 'desc' },
    });

    return Promise.all(
      courses.map((course) => this.decorateCourseForUser(user, course)),
    );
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
    const isVisibleToStudents = course.officialTree.isPublic === true;

    if (!isOwner && !(this.isStudent(user) && isVisibleToStudents)) {
      throw new ForbiddenException('You do not have access to this course.');
    }

    return this.decorateCourseForUser(user, course);
  }

  async deleteCourse(user: AuthUser, courseId: string) {
    await this.ensureDatabaseReady();

    const course = await this.getOwnedCourseOrThrow(user, courseId);
    const courseTrees = await this.prisma.tree.findMany({
      where: { courseId },
      select: { id: true },
    });
    const deletedTreeIds = Array.from(
      new Set([course.officialTreeId, ...courseTrees.map((tree) => tree.id)]),
    );

    await this.prisma.$transaction(async (tx) => {
      if (deletedTreeIds.length > 0) {
        await tx.document.deleteMany({
          where: {
            name: {
              in: deletedTreeIds.map((treeId) => `tree:${treeId}`),
            },
          },
        });
      }

      await tx.course.delete({
        where: { id: courseId },
      });
    });

    return {
      deletedCourseId: courseId,
      deletedTreeIds,
    };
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
    await this.ensureDatabaseReady();

    if (!this.isStudent(user)) {
      throw new ForbiddenException('Only students can fork a course.');
    }

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        officialTree: {
          include: {
            nodes: true,
            edges: true,
          },
        },
      },
    });

    if (!course || !course.officialTree.isPublic) {
      throw new NotFoundException(`Course ${courseId} was not found.`);
    }

    const existingPersonalTree = await this.prisma.tree.findFirst({
      where: {
        courseId,
        ownerUserId: user.userId,
        treeType: 'personal',
      },
    });

    if (existingPersonalTree) {
      return existingPersonalTree;
    }

    return this.prisma.$transaction(async (tx) => {
      const personalTree = await tx.tree.create({
        data: {
          title: `${course.title} - ${user.displayName}`,
          description: course.description,
          ownerUserId: user.userId,
          isPublic: false,
          treeType: 'personal',
          courseId,
          parentTreeId: course.officialTreeId,
        },
      });

      const nodeIdMap = new Map<string, string>();

      for (const node of course.officialTree.nodes) {
        const createdNode = await tx.node.create({
          data: {
            title: node.title,
            treeId: personalTree.id,
            metadata:
              node.metadata === null
                ? Prisma.JsonNull
                : (node.metadata as Prisma.InputJsonValue),
          },
        });
        nodeIdMap.set(node.id, createdNode.id);
      }

      for (const edge of course.officialTree.edges) {
        const sourceNodeId = nodeIdMap.get(edge.sourceNodeId);
        const targetNodeId = nodeIdMap.get(edge.targetNodeId);

        if (!sourceNodeId || !targetNodeId) {
          continue;
        }

        await tx.edge.create({
          data: {
            treeId: personalTree.id,
            sourceNodeId,
            targetNodeId,
          },
        });
      }

      return personalTree;
    });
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
