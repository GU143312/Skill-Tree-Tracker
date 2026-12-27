/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return */
import { BadRequestException } from '@nestjs/common';
import { TreeService } from './tree.service';

type EdgeRecord = {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
};

type FuzzPrismaMock = {
  ensureReady: jest.Mock<Promise<boolean>, [boolean?]>;
  $transaction: jest.Mock<Promise<unknown>, [(tx: unknown) => unknown]>;
  $executeRaw: jest.Mock<Promise<number>, unknown[]>;
  $queryRaw: jest.Mock<Promise<Array<{ exists: boolean }>>, unknown[]>;
  tree: {
    update: jest.Mock;
    findUnique: jest.Mock<Promise<unknown>, unknown[]>;
    create: jest.Mock;
  };
  node: {
    create: jest.Mock;
    delete: jest.Mock;
    findMany: jest.Mock<
      Promise<{ id: string }[]>,
      [{ where: { id?: { in?: string[] } } }]
    >;
  };
  edge: {
    create: jest.Mock<Promise<EdgeRecord>, [{ data: EdgeRecord }]>;
  };
};

const teacher = {
  userId: 'teacher-fuzz',
  email: 'teacher@example.com',
  displayName: 'Teacher',
  role: 'teacher' as const,
};

function makePrng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function pathExists(
  edges: EdgeRecord[],
  sourceNodeId: string,
  targetNodeId: string,
) {
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const next = adjacency.get(edge.sourceNodeId) ?? [];
    next.push(edge.targetNodeId);
    adjacency.set(edge.sourceNodeId, next);
  }

  const stack = [sourceNodeId];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current)) continue;
    if (current === targetNodeId) return true;
    visited.add(current);
    stack.push(...(adjacency.get(current) ?? []));
  }

  return false;
}

function graphHasCycle(edges: EdgeRecord[]) {
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const next = adjacency.get(edge.sourceNodeId) ?? [];
    next.push(edge.targetNodeId);
    adjacency.set(edge.sourceNodeId, next);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(nodeId: string): boolean {
    if (visiting.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;

    visiting.add(nodeId);
    for (const nextNodeId of adjacency.get(nodeId) ?? []) {
      if (visit(nextNodeId)) return true;
    }
    visiting.delete(nodeId);
    visited.add(nodeId);
    return false;
  }

  return Array.from(adjacency.keys()).some((nodeId) => visit(nodeId));
}

function createFuzzHarness(nodeIds: string[]) {
  const edges: EdgeRecord[] = [];
  const treeId = 'tree-fuzz';
  const prisma: FuzzPrismaMock = {
    ensureReady: jest.fn().mockResolvedValue(true),
    $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
      Promise.resolve(callback(prisma)),
    ),
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockImplementation(() => {
      const sourceNodeId = currentCandidate?.sourceNodeId ?? '';
      const targetNodeId = currentCandidate?.targetNodeId ?? '';
      return Promise.resolve([
        {
          exists:
            sourceNodeId === targetNodeId ||
            pathExists(edges, targetNodeId, sourceNodeId),
        },
      ]);
    }),
    tree: {
      update: jest.fn(),
      findUnique: jest.fn((args?: { include?: { nodes?: unknown } }) => {
        const nodeFilter = args?.include?.nodes as
          | { where?: { id?: { in?: string[] } } }
          | false
          | undefined;
        const requestedNodeIds =
          nodeFilter && nodeFilter !== false
            ? (nodeFilter.where?.id?.in ?? nodeIds)
            : [];

        return Promise.resolve({
          id: treeId,
          ownerUserId: teacher.userId,
          treeType: 'official',
          nodes: [...new Set(requestedNodeIds)].map((id) => ({ id })),
          course: null,
          officialForCourse: null,
        });
      }),
      create: jest.fn(),
    },
    node: {
      create: jest.fn(),
      delete: jest.fn(),
      findMany: jest.fn((args?: { where?: { id?: { in?: string[] } } }) =>
        Promise.resolve((args?.where?.id?.in ?? nodeIds).map((id) => ({ id }))),
      ),
    },
    edge: {
      create: jest.fn(({ data }: { data: EdgeRecord }) => {
        const duplicate = edges.some(
          (edge) =>
            edge.sourceNodeId === data.sourceNodeId &&
            edge.targetNodeId === data.targetNodeId,
        );
        if (duplicate) {
          const error = new Error('duplicate edge') as Error & {
            code?: string;
          };
          error.code = 'P2002';
          throw error;
        }

        const edge = {
          id: `edge-${edges.length + 1}`,
          sourceNodeId: data.sourceNodeId,
          targetNodeId: data.targetNodeId,
        };
        edges.push(edge);
        return Promise.resolve(edge);
      }),
    },
  };

  let currentCandidate: Pick<
    EdgeRecord,
    'sourceNodeId' | 'targetNodeId'
  > | null = null;

  return {
    edges,
    prisma,
    service: new TreeService(prisma as never),
    treeId,
    async createEdge(sourceNodeId: string, targetNodeId: string) {
      currentCandidate = { sourceNodeId, targetNodeId };
      try {
        return await this.service.createEdge(
          teacher,
          treeId,
          sourceNodeId,
          targetNodeId,
        );
      } finally {
        currentCandidate = null;
      }
    },
  };
}

describe('TreeService DAG fuzz checks', () => {
  it('keeps randomly generated edge operations acyclic', async () => {
    const nodeIds = Array.from({ length: 14 }, (_, index) => `node-${index}`);
    const harness = createFuzzHarness(nodeIds);
    const random = makePrng(0xc0ffee);
    let acceptedEdges = 0;
    let rejectedCycles = 0;

    for (let step = 0; step < 160; step += 1) {
      const sourceIndex = Math.floor(random() * nodeIds.length);
      const targetIndex =
        step % 7 === 0
          ? Math.max(0, sourceIndex - 1)
          : Math.floor(random() * nodeIds.length);
      const sourceNodeId = nodeIds[sourceIndex];
      const targetNodeId = nodeIds[targetIndex];

      try {
        await harness.createEdge(sourceNodeId, targetNodeId);
        acceptedEdges += 1;
      } catch (error) {
        if (!(error instanceof BadRequestException)) {
          throw error;
        }
        rejectedCycles += 1;
      }

      expect(graphHasCycle(harness.edges)).toBe(false);
    }

    expect(acceptedEdges).toBeGreaterThan(0);
    expect(rejectedCycles).toBeGreaterThan(0);
    expect(harness.prisma.$executeRaw).toHaveBeenCalledTimes(160);
  });
});
