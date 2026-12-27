import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CourseService } from './course.service';

describe('CourseService', () => {
  const transactionResult = {
    id: 'course-1',
    title: 'React Basics',
    description: 'Intro course',
    ownerUserId: 'teacher-1',
    officialTreeId: 'tree-1',
    status: 'draft',
    officialTree: {
      id: 'tree-1',
      title: 'React Basics',
      description: 'Intro course',
    },
  };

  const prisma = {
    ensureReady: jest.fn().mockResolvedValue(true),
    $transaction: jest.fn(),
    course: {
      delete: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    document: {
      deleteMany: jest.fn(),
    },
    user: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    tree: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    courseStudentPermission: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
  };

  let service: CourseService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CourseService(prisma as never);
  });

  it('allows a teacher to create a course and official tree', async () => {
    prisma.$transaction.mockImplementation(
      (callback: (tx: unknown) => unknown) =>
        callback({
          tree: {
            create: jest.fn().mockResolvedValue({
              id: 'tree-1',
              title: 'React Basics',
              description: 'Intro course',
              isPublic: true,
              treeType: 'official',
            }),
            update: jest.fn().mockResolvedValue({ id: 'tree-1' }),
          },
          course: {
            create: jest.fn().mockResolvedValue({
              id: 'course-1',
              title: 'React Basics',
              description: 'Intro course',
              ownerUserId: 'teacher-1',
              officialTreeId: 'tree-1',
              status: 'draft',
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          },
        }),
    );

    const result = await service.createCourse(
      {
        userId: 'teacher-1',
        email: 'teacher@example.com',
        displayName: 'Teacher',
        role: 'teacher',
      },
      { title: 'React Basics', description: 'Intro course' },
    );

    expect(result).toMatchObject(transactionResult);
    expect(result.createdAt).toBeInstanceOf(Date);
    expect(result.updatedAt).toBeInstanceOf(Date);
  });

  it('rejects course creation for students', async () => {
    await expect(
      service.createCourse(
        {
          userId: 'student-1',
          email: 'student@example.com',
          displayName: 'Student',
          role: 'student',
        },
        { title: 'React Basics' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lists only the teacher owned courses for teachers', async () => {
    prisma.course.findMany.mockResolvedValue([transactionResult]);

    const result = await service.listCourses({
      userId: 'teacher-1',
      email: 'teacher@example.com',
      displayName: 'Teacher',
      role: 'teacher',
    });

    expect(prisma.course.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ownerUserId: 'teacher-1' },
      }),
    );
    expect(result).toEqual([{ ...transactionResult, hasDraft: false }]);
  });

  it('lists all public official tree courses for students', async () => {
    prisma.courseStudentPermission.findUnique.mockResolvedValue(null);
    prisma.tree.findFirst.mockResolvedValue(null);
    prisma.course.findMany.mockResolvedValue([
      {
        ...transactionResult,
        status: 'published',
        trees: [],
        studentPermissions: [],
        officialTree: {
          id: 'tree-1',
          title: 'React Basics',
          description: 'Intro course',
          isPublic: true,
          treeType: 'official',
        },
      },
    ]);

    await service.listCourses({
      userId: 'student-1',
      email: 'student@example.com',
      displayName: 'Student',
      role: 'student',
    });

    expect(prisma.course.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'published',
          OR: [
            { audience: 'open' },
            {
              audience: 'enrolled',
              studentPermissions: { some: { studentUserId: 'student-1' } },
            },
          ],
          officialTree: {
            isPublic: true,
          },
        },
      }),
    );
  });

  it('returns an existing personal branch when a student forks again', async () => {
    prisma.course.findUnique.mockResolvedValue({
      ...transactionResult,
      status: 'published',
      officialTree: { id: 'tree-1', isPublic: true },
    });
    const create = jest.fn();
    prisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
      run({
        $executeRaw: jest.fn(),
        tree: {
          findUnique: jest.fn().mockResolvedValue({
            isPublic: true,
            treeType: 'official',
            ownerUserId: 'teacher-1',
            course: { status: 'published' },
          }),
          findFirst: jest.fn().mockResolvedValue({ id: 'personal-tree-1' }),
          create,
        },
      }),
    );
    await expect(
      service.forkCourse(
        {
          userId: 'student-1',
          email: 'student@example.com',
          displayName: 'Student',
          role: 'student',
        },
        'course-1',
      ),
    ).resolves.toMatchObject({ id: 'personal-tree-1' });
    expect(create).not.toHaveBeenCalled();
  });

  it('allows the course owner to grant official tree editing to a student', async () => {
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-1',
      ownerUserId: 'teacher-1',
      officialTree: { id: 'tree-1' },
    });
    prisma.user.findFirst.mockResolvedValue({
      id: 'student-1',
      displayName: 'Student',
      email: 'student@example.com',
    });
    prisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
      run({
        $executeRaw: jest.fn(),
        tree: { update: jest.fn() },
        course: prisma.course,
        courseStudentPermission: prisma.courseStudentPermission,
      }),
    );
    prisma.courseStudentPermission.upsert.mockResolvedValue({
      courseId: 'course-1',
      studentUserId: 'student-1',
      canEditOfficialTree: true,
    });

    await expect(
      service.setOfficialEditPermission(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'course-1',
        'student-1',
        true,
      ),
    ).resolves.toMatchObject({
      studentUserId: 'student-1',
      canEditOfficialTree: true,
    });
  });

  it('allows the owner teacher to delete a course and its collaboration documents', async () => {
    const documentDeleteMany = jest.fn().mockResolvedValue({ count: 2 });
    const courseDelete = jest.fn().mockResolvedValue({ id: 'course-1' });
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-1',
      ownerUserId: 'teacher-1',
      officialTreeId: 'official-tree-1',
      officialTree: { id: 'official-tree-1' },
    });
    prisma.tree.findMany.mockResolvedValue([
      { id: 'official-tree-1' },
      { id: 'personal-tree-1' },
    ]);
    prisma.$transaction.mockImplementation(
      (callback: (tx: unknown) => unknown) =>
        callback({
          $executeRaw: jest.fn(),
          node: { findFirst: jest.fn() },
          assessmentAttempt: { findFirst: jest.fn() },
          learningCompletion: { findFirst: jest.fn() },
          lessonStudy: { findFirst: jest.fn() },
          studyGoal: { findFirst: jest.fn() },
          tree: prisma.tree,
          document: { deleteMany: documentDeleteMany },
          course: { delete: courseDelete },
        }),
    );

    await expect(
      service.deleteCourse(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'course-1',
      ),
    ).resolves.toEqual({
      deletedCourseId: 'course-1',
      deletedTreeIds: ['official-tree-1', 'personal-tree-1'],
    });
    expect(documentDeleteMany).toHaveBeenCalledWith({
      where: {
        name: {
          in: [
            'tree:official-tree-1',
            'updates:official-tree-1',
            'tree:personal-tree-1',
            'updates:personal-tree-1',
          ],
        },
      },
    });
    expect(courseDelete).toHaveBeenCalledWith({ where: { id: 'course-1' } });
  });

  it('rejects course deletion for students even when they have edit permission', async () => {
    await expect(
      service.deleteCourse(
        {
          userId: 'student-1',
          email: 'student@example.com',
          displayName: 'Student',
          role: 'student',
        },
        'course-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.course.findUnique).not.toHaveBeenCalled();
  });

  it('rejects course deletion for non-owner teachers', async () => {
    prisma.course.findUnique.mockResolvedValue({
      id: 'course-1',
      ownerUserId: 'teacher-2',
      officialTreeId: 'official-tree-1',
      officialTree: { id: 'official-tree-1' },
    });

    await expect(
      service.deleteCourse(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'course-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.tree.findMany).not.toHaveBeenCalled();
  });

  it('returns not found when deleting a missing course', async () => {
    prisma.course.findUnique.mockResolvedValue(null);

    await expect(
      service.deleteCourse(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'missing-course',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
