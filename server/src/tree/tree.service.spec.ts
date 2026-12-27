/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { TreeService } from './tree.service';

describe('TreeService permissions and DAG logic', () => {
  const prisma = {
    ensureReady: jest.fn().mockResolvedValue(true),
    $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
      Promise.resolve(callback(prisma)),
    ),
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([{ exists: false }]),
    treeSnapshot: { create: jest.fn() },
    tree: {
      update: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    node: {
      updateMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    edge: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      findFirst: jest.fn(),
    },
    skillTreeDraft: {
      findUnique: jest.fn(),
    },
    // 注意：不再需要 courseStudentPermission 的 mock
  };

  let service: TreeService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(
      (callback: (tx: unknown) => unknown) => Promise.resolve(callback(prisma)),
    );
    service = new TreeService(prisma as never);
    prisma.$executeRaw.mockResolvedValue(1);
    prisma.$queryRaw.mockResolvedValue([{ exists: false }]);
    prisma.node.findMany.mockImplementation(
      (query: { where?: { id?: { in?: string[] } } }) =>
        Promise.resolve((query.where?.id?.in ?? []).map((id) => ({ id }))),
    );
  });

  it('allows students to read public course trees', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      title: 'React Basics',
      ownerUserId: 'teacher-1',
      isPublic: true,
      treeType: 'official',
      courseId: 'course-1',
      course: {
        status: 'published',
        id: 'course-1',
        ownerUserId: 'teacher-1',
        studentPermissions: [],
      },
      nodes: [],
      edges: [],
    });

    await expect(
      service.getTree(
        {
          userId: 'student-1',
          email: 'student@example.com',
          displayName: 'Student',
          role: 'student',
        },
        'tree-1',
      ),
    ).resolves.toMatchObject({ id: 'tree-1' });
  });

  it('blocks students from creating nodes on official tree without permission', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      ownerUserId: 'teacher-2',
      treeType: 'official',
      courseId: 'course-1',
      isPublic: true,
      course: {
        status: 'published',
        id: 'course-1',
        ownerUserId: 'teacher-2',
        studentPermissions: [], // 空数组表示无编辑权限
      },
      nodes: [], // 新版方法会同时查询 nodes，必须提供
    });

    await expect(
      service.createNode(
        {
          userId: 'student-1',
          email: 'student@example.com',
          displayName: 'Student',
          role: 'student',
        },
        'tree-1',
        'New Node',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows an authorized student to create nodes on an official tree', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      courseId: 'course-1',
      isPublic: true,
      course: {
        status: 'published',
        id: 'course-1',
        ownerUserId: 'teacher-1',
        studentPermissions: [{ canEditOfficialTree: true }], // 授予编辑权限
      },
      nodes: [],
    });
    prisma.node.create.mockResolvedValue({
      id: 'node-1',
      title: 'Student Node',
      treeId: 'tree-1',
    });

    await expect(
      service.createNode(
        {
          userId: 'student-1',
          email: 'student@example.com',
          displayName: 'Student',
          role: 'student',
        },
        'tree-1',
        'Student Node',
      ),
    ).resolves.toMatchObject({ id: 'node-1' });
  });

  it('updates node title and metadata when writer has edit permission', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      courseId: 'course-1',
      isPublic: true,
      course: {
        status: 'published',
        id: 'course-1',
        ownerUserId: 'teacher-1',
        studentPermissions: [{ canEditOfficialTree: true }],
      },
      nodes: [{ id: 'node-1' }],
    });
    prisma.node.findFirst.mockResolvedValue({
      id: 'node-1',
      treeId: 'tree-1',
      title: 'Old Title',
      metadata: { status: 'available', position: { x: 120, y: 180 } },
    });
    prisma.node.update.mockResolvedValue({
      id: 'node-1',
      treeId: 'tree-1',
      title: 'New Title',
      metadata: {
        label: 'New Title',
        subtitle: 'Step 3',
        description: 'Updated description',
        status: 'available',
        position: { x: 120, y: 180 },
      },
    });

    await expect(
      service.updateNode(
        {
          userId: 'student-1',
          email: 'student@example.com',
          displayName: 'Student',
          role: 'student',
        },
        'tree-1',
        'node-1',
        {
          title: 'New Title',
          metadata: {
            label: 'New Title',
            subtitle: 'Step 3',
            description: 'Updated description',
          },
        },
      ),
    ).resolves.toMatchObject({
      id: 'node-1',
      title: 'New Title',
    });

    const updateCall = prisma.node.update.mock.calls[0]?.[0] as {
      where?: { id?: string };
      data?: { title?: string; metadata?: Record<string, unknown> };
    };

    expect(updateCall.where?.id).toBe('node-1');
    expect(updateCall.data?.title).toBe('New Title');
    expect(updateCall.data?.metadata).not.toHaveProperty('status');
    expect(updateCall.data?.metadata).toMatchObject({
      position: { x: 120, y: 180 },
      label: 'New Title',
    });
  });

  it('allows edge creation when nodes exist and no cycle is detected', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [{ id: 'node-a' }, { id: 'node-b' }],
      course: null,
      officialForCourse: null,
    });
    prisma.edge.create.mockResolvedValue({
      id: 'edge-1',
      sourceNodeId: 'node-a',
      targetNodeId: 'node-b',
    });
    prisma.$queryRaw.mockResolvedValue([{ exists: false }]);

    await expect(
      service.createEdge(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'node-a',
        'node-b',
      ),
    ).resolves.toMatchObject({ id: 'edge-1' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('takes a tree-scoped advisory transaction lock before edge cycle validation', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [{ id: 'node-a' }, { id: 'node-b' }],
      course: null,
      officialForCourse: null,
    });
    prisma.edge.create.mockResolvedValue({
      id: 'edge-1',
      sourceNodeId: 'node-a',
      targetNodeId: 'node-b',
    });
    prisma.$queryRaw.mockResolvedValue([{ exists: false }]);

    await service.createEdge(
      {
        userId: 'teacher-1',
        email: 'teacher@example.com',
        displayName: 'Teacher',
        role: 'teacher',
      },
      'tree-1',
      'node-a',
      'node-b',
    );

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.node.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.node.findMany.mock.invocationCallOrder[0],
    );
    expect(prisma.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.edge.create.mock.invocationCallOrder[0],
    );
  });

  it('blocks edge creation and throws BadRequestException when a cycle is detected', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [{ id: 'node-b' }, { id: 'node-a' }],
      course: null,
      officialForCourse: null,
    });
    prisma.$queryRaw.mockResolvedValue([{ exists: true }]);

    await expect(
      service.createEdge(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'node-b',
        'node-a',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks self edges as immediate cycles', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [{ id: 'node-a' }],
      course: null,
      officialForCourse: null,
    });

    await expect(
      service.createEdge(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'node-a',
        'node-a',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.edge.create).not.toHaveBeenCalled();
  });

  it('blocks edge creation when one node is outside the target tree', async () => {
    prisma.node.findMany.mockResolvedValueOnce([{ id: 'node-a' }]);
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [{ id: 'node-a' }],
      course: null,
      officialForCourse: null,
    });

    await expect(
      service.createEdge(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'node-a',
        'node-missing',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(prisma.edge.create).not.toHaveBeenCalled();
  });

  it('maps duplicate edge database errors to BadRequestException', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [{ id: 'node-a' }, { id: 'node-b' }],
      course: null,
      officialForCourse: null,
    });
    prisma.edge.create.mockRejectedValue({ code: 'P2002' });

    await expect(
      service.createEdge(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'node-a',
        'node-b',
      ),
    ).rejects.toThrow('This dependency edge already exists.');
  });

  it('maps foreign-key edge write errors to BadRequestException', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [{ id: 'node-a' }, { id: 'node-b' }],
      course: null,
      officialForCourse: null,
    });
    prisma.edge.create.mockRejectedValue({ code: 'P2003' });

    await expect(
      service.createEdge(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'node-a',
        'node-b',
      ),
    ).rejects.toThrow('Cannot create edge because nodes do not exist.');
  });

  it('allows teachers to delete an existing edge from their tree', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [],
      course: null,
      officialForCourse: null,
    });
    prisma.edge.findFirst.mockResolvedValue({
      id: 'edge-1',
      treeId: 'tree-1',
      sourceNodeId: 'node-a',
      targetNodeId: 'node-b',
    });
    prisma.edge.delete.mockResolvedValue({ id: 'edge-1' });

    await expect(
      service.deleteEdge(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'edge-1',
      ),
    ).resolves.toEqual({ deletedEdgeId: 'edge-1' });

    expect(prisma.edge.delete).toHaveBeenCalledWith({
      where: { id: 'edge-1' },
    });
  });

  it('imports a skill tree draft by appending real nodes and edges', async () => {
    prisma.tree.findUnique
      .mockResolvedValueOnce({
        id: 'tree-1',
        ownerUserId: 'teacher-1',
        treeType: 'official',
        nodes: [],
        course: null,
        officialForCourse: null,
      })
      .mockResolvedValueOnce({
        id: 'tree-1',
        title: 'Tree',
        ownerUserId: 'teacher-1',
        isPublic: true,
        treeType: 'official',
        courseId: null,
        nodes: [
          {
            id: 'node-real-a',
            completions: [],
            assessmentQuestions: [],
            quizVersion: 1,
            manualLocked: false,
            title: 'A',
            metadata: null,
          },
          {
            id: 'node-real-b',
            completions: [],
            assessmentQuestions: [],
            quizVersion: 1,
            manualLocked: false,
            title: 'B',
            metadata: null,
          },
        ],
        edges: [
          {
            id: 'edge-real-1',
            treeId: 'tree-1',
            sourceNodeId: 'node-real-a',
            targetNodeId: 'node-real-b',
          },
        ],
        course: null,
        officialForCourse: null,
      });
    prisma.skillTreeDraft.findUnique.mockResolvedValue({
      createdBy: 'teacher-1',
      id: 'draft-1',
      durationWeeks: 2,
      nodes: [
        { id: 'draft-a', title: 'A', description: 'First' },
        { id: 'draft-b', title: 'B', description: 'Second' },
      ],
      edges: [{ sourceId: 'draft-a', targetId: 'draft-b' }],
    });
    prisma.node.create
      .mockResolvedValueOnce({ id: 'node-real-a' })
      .mockResolvedValueOnce({ id: 'node-real-b' });
    prisma.edge.create.mockResolvedValue({ id: 'edge-real-1' });

    await expect(
      service.importDraft(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'draft-1',
        'append',
      ),
    ).resolves.toMatchObject({ id: 'tree-1', accessMode: 'editable' });

    expect(prisma.edge.deleteMany).not.toHaveBeenCalled();
    expect(prisma.node.deleteMany).not.toHaveBeenCalled();
    expect(prisma.node.create).toHaveBeenCalledTimes(2);
    expect(prisma.edge.create).toHaveBeenCalledWith({
      data: {
        treeId: 'tree-1',
        sourceNodeId: 'node-real-a',
        targetNodeId: 'node-real-b',
      },
    });

    const firstCreateCall = prisma.node.create.mock.calls[0]?.[0] as {
      data?: {
        metadata?: {
          status?: string;
          position?: { x: number; y: number };
        };
      };
    };
    const secondCreateCall = prisma.node.create.mock.calls[1]?.[0] as {
      data?: {
        metadata?: {
          status?: string;
          position?: { x: number; y: number };
        };
      };
    };

    expect(firstCreateCall.data?.metadata).not.toHaveProperty('status');
    expect(secondCreateCall.data?.metadata).not.toHaveProperty('status');
    expect(secondCreateCall.data?.metadata?.position?.x).toBeGreaterThan(
      firstCreateCall.data?.metadata?.position?.x ?? 0,
    );
    expect(secondCreateCall.data?.metadata?.position?.y).toBe(
      firstCreateCall.data?.metadata?.position?.y,
    );
  });

  it('imports a skill tree draft by replacing the current tree', async () => {
    prisma.tree.findUnique
      .mockResolvedValueOnce({
        revision: 5,
        id: 'tree-1',
        ownerUserId: 'teacher-1',
        treeType: 'official',
        nodes: [],
        course: null,
        officialForCourse: null,
      })
      .mockResolvedValueOnce({
        id: 'tree-1',
        title: 'Tree',
        ownerUserId: 'teacher-1',
        isPublic: true,
        treeType: 'official',
        courseId: null,
        nodes: [
          {
            id: 'node-real-a',
            completions: [],
            assessmentQuestions: [],
            quizVersion: 1,
            manualLocked: false,
            title: 'A',
            metadata: null,
          },
        ],
        edges: [],
        course: null,
        officialForCourse: null,
      });
    prisma.skillTreeDraft.findUnique.mockResolvedValue({
      createdBy: 'teacher-1',
      id: 'draft-1',
      durationWeeks: 1,
      nodes: [{ id: 'draft-a', title: 'A', description: 'First' }],
      edges: [],
    });
    prisma.node.create.mockResolvedValue({ id: 'node-real-a' });

    await service.importDraft(
      {
        userId: 'teacher-1',
        email: 'teacher@example.com',
        displayName: 'Teacher',
        role: 'teacher',
      },
      'tree-1',
      'draft-1',
      'replace',
      5,
    );

    expect(prisma.edge.deleteMany).toHaveBeenCalledWith({
      where: { treeId: 'tree-1' },
    });
    expect(prisma.node.deleteMany).not.toHaveBeenCalled();
    expect(prisma.treeSnapshot.create).toHaveBeenCalledTimes(1);
    expect(prisma.node.updateMany).toHaveBeenCalledWith({
      where: { treeId: 'tree-1', archivedAt: null },
      data: { archivedAt: expect.any(Date) as unknown as Date },
    });
  });

  it('lays out imported draft nodes in a tree-like branching structure', async () => {
    prisma.tree.findUnique
      .mockResolvedValueOnce({
        id: 'tree-1',
        ownerUserId: 'teacher-1',
        treeType: 'official',
        nodes: [],
        course: null,
        officialForCourse: null,
      })
      .mockResolvedValueOnce({
        id: 'tree-1',
        title: 'Tree',
        ownerUserId: 'teacher-1',
        isPublic: true,
        treeType: 'official',
        courseId: null,
        nodes: [],
        edges: [],
        course: null,
        officialForCourse: null,
      });

    prisma.skillTreeDraft.findUnique.mockResolvedValue({
      createdBy: 'teacher-1',
      id: 'draft-branch',
      durationWeeks: 6,
      nodes: [
        { id: 'draft-root', title: 'Root', description: 'Root node' },
        { id: 'draft-left', title: 'Left', description: 'Left child' },
        { id: 'draft-right', title: 'Right', description: 'Right child' },
        { id: 'draft-leaf', title: 'Leaf', description: 'Leaf node' },
      ],
      edges: [
        { sourceId: 'draft-root', targetId: 'draft-left' },
        { sourceId: 'draft-root', targetId: 'draft-right' },
        { sourceId: 'draft-left', targetId: 'draft-leaf' },
      ],
    });

    prisma.node.create
      .mockResolvedValueOnce({ id: 'node-root' })
      .mockResolvedValueOnce({ id: 'node-left' })
      .mockResolvedValueOnce({ id: 'node-right' })
      .mockResolvedValueOnce({ id: 'node-leaf' });
    prisma.edge.create.mockResolvedValue({ id: 'edge-branch' });

    await service.importDraft(
      {
        userId: 'teacher-1',
        email: 'teacher@example.com',
        displayName: 'Teacher',
        role: 'teacher',
      },
      'tree-1',
      'draft-branch',
      'append',
    );

    const byLabel = new Map<
      string,
      { x: number; y: number; status: string | undefined; week?: number }
    >();
    for (const call of prisma.node.create.mock.calls) {
      const payload = call[0] as {
        data?: {
          metadata?: {
            label?: string;
            status?: string;
            subtitle?: string;
            position?: { x: number; y: number };
          };
        };
      };
      const label = payload.data?.metadata?.label;
      const position = payload.data?.metadata?.position;
      const subtitle = payload.data?.metadata?.subtitle;
      const week =
        typeof subtitle === 'string' && subtitle.startsWith('Week ')
          ? Number(subtitle.replace('Week ', ''))
          : undefined;
      if (!label || !position) continue;
      byLabel.set(label, {
        x: position.x,
        y: position.y,
        status: payload.data?.metadata?.status,
        week,
      });
    }

    const root = byLabel.get('Root');
    const left = byLabel.get('Left');
    const right = byLabel.get('Right');
    const leaf = byLabel.get('Leaf');

    expect(root).toBeDefined();
    expect(left).toBeDefined();
    expect(right).toBeDefined();
    expect(leaf).toBeDefined();

    expect(root?.status).toBeUndefined();
    expect(left?.x ?? 0).toBeGreaterThan(root?.x ?? 0);
    expect(right?.x ?? 0).toBeGreaterThan(root?.x ?? 0);
    expect(leaf?.x ?? 0).toBeGreaterThan(left?.x ?? 0);
    expect(left?.y).not.toBe(right?.y);
    const weeks = [root?.week, left?.week, right?.week, leaf?.week].filter(
      (value): value is number =>
        typeof value === 'number' && !Number.isNaN(value),
    );
    expect(Math.min(...weeks)).toBe(1);
    expect(Math.max(...weeks)).toBe(6);
  });

  it('rejects importing a missing skill tree draft', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [],
      course: null,
      officialForCourse: null,
    });
    prisma.skillTreeDraft.findUnique.mockResolvedValue(null);

    await expect(
      service.importDraft(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'draft-missing',
        'append',
      ),
    ).rejects.toThrow('Skill tree draft draft-missing was not found.');
  });

  it('rejects deleting an edge outside the target tree', async () => {
    prisma.tree.findUnique.mockResolvedValue({
      id: 'tree-1',
      ownerUserId: 'teacher-1',
      treeType: 'official',
      nodes: [],
      course: null,
      officialForCourse: null,
    });
    prisma.edge.findFirst.mockResolvedValue(null);

    await expect(
      service.deleteEdge(
        {
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        },
        'tree-1',
        'edge-missing',
      ),
    ).rejects.toThrow('Edge edge-missing was not found in this tree.');
  });
});
