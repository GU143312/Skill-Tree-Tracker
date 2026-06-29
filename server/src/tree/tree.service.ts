import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { Tree, Node, Edge, Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';

type PrismaWriteClient = PrismaService | Prisma.TransactionClient;

type TreeWithAccess = Tree & {
  nodes: Node[];
  edges: Edge[];
  accessMode: 'readonly' | 'editable';
};

type ImportDraftMode = 'append' | 'replace';

type DraftNode = {
  id: string;
  title: string;
  description: string;
};

type DraftEdge = {
  sourceId: string;
  targetId: string;
};

type DraftLayoutNode = {
  node: DraftNode;
  level: number;
  orderInLevel: number;
  incomingCount: number;
  position: { x: number; y: number };
};

// 优化：在上下文中直接包含用户的预加载权限，彻底告别 N+1
type TreeAccessContext = {
  id: string;
  ownerUserId: string | null;
  isPublic: boolean;
  treeType: string;
  courseId: string | null;
  officialForCourse: {
    id: string;
    ownerUserId: string;
    studentPermissions?: { canEditOfficialTree: boolean }[];
  } | null;
  course: {
    id: string;
    ownerUserId: string;
    studentPermissions?: { canEditOfficialTree: boolean }[];
  } | null;
};

function asJsonObject(value: Prisma.JsonValue | null): Prisma.JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value;
}

function parseDraftNodes(value: Prisma.JsonValue): DraftNode[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const node = item as Record<string, unknown>;
    if (
      typeof node.id !== 'string' ||
      typeof node.title !== 'string' ||
      typeof node.description !== 'string'
    ) {
      return [];
    }

    return [
      {
        id: node.id,
        title: node.title,
        description: node.description,
      },
    ];
  });
}

function parseDraftEdges(value: Prisma.JsonValue): DraftEdge[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const edge = item as Record<string, unknown>;
    if (
      typeof edge.sourceId !== 'string' ||
      typeof edge.targetId !== 'string'
    ) {
      return [];
    }

    return [
      {
        sourceId: edge.sourceId,
        targetId: edge.targetId,
      },
    ];
  });
}

function buildDraftTreeLayout(
  draftNodes: DraftNode[],
  draftEdges: DraftEdge[],
): { nodes: DraftLayoutNode[]; edges: DraftEdge[] } {
  const nodeIndex = new Map<string, number>();
  for (const [index, node] of draftNodes.entries()) {
    nodeIndex.set(node.id, index);
  }

  const uniqueEdges: DraftEdge[] = [];
  const seenEdgeKeys = new Set<string>();
  for (const edge of draftEdges) {
    if (!nodeIndex.has(edge.sourceId) || !nodeIndex.has(edge.targetId))
      continue;
    if (edge.sourceId === edge.targetId) continue;
    const edgeKey = `${edge.sourceId}:${edge.targetId}`;
    if (seenEdgeKeys.has(edgeKey)) continue;
    seenEdgeKeys.add(edgeKey);
    uniqueEdges.push(edge);
  }

  const incomingCount = new Map<string, number>();
  const incomingMutable = new Map<string, number>();
  const parents = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  for (const node of draftNodes) {
    incomingCount.set(node.id, 0);
    incomingMutable.set(node.id, 0);
    parents.set(node.id, []);
    children.set(node.id, []);
  }

  for (const edge of uniqueEdges) {
    incomingCount.set(
      edge.targetId,
      (incomingCount.get(edge.targetId) ?? 0) + 1,
    );
    incomingMutable.set(
      edge.targetId,
      (incomingMutable.get(edge.targetId) ?? 0) + 1,
    );
    parents.get(edge.targetId)?.push(edge.sourceId);
    children.get(edge.sourceId)?.push(edge.targetId);
  }

  const queue = draftNodes
    .map((node) => node.id)
    .filter((nodeId) => (incomingMutable.get(nodeId) ?? 0) === 0)
    .sort((left, right) => {
      return (nodeIndex.get(left) ?? 0) - (nodeIndex.get(right) ?? 0);
    });

  if (queue.length === 0 && draftNodes.length > 0) {
    queue.push(
      ...draftNodes
        .map((node) => node.id)
        .sort((left, right) => {
          return (nodeIndex.get(left) ?? 0) - (nodeIndex.get(right) ?? 0);
        }),
    );
  }

  const topologicalOrder: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    if (topologicalOrder.includes(current)) continue;

    topologicalOrder.push(current);
    for (const childId of children.get(current) ?? []) {
      const nextIncoming = (incomingMutable.get(childId) ?? 0) - 1;
      incomingMutable.set(childId, nextIncoming);
      if (nextIncoming === 0) {
        queue.push(childId);
      }
    }

    queue.sort((left, right) => {
      return (nodeIndex.get(left) ?? 0) - (nodeIndex.get(right) ?? 0);
    });
  }

  for (const node of draftNodes) {
    if (!topologicalOrder.includes(node.id)) {
      topologicalOrder.push(node.id);
    }
  }

  const primaryParentByNode = new Map<string, string>();
  const treeChildren = new Map<string, string[]>();
  for (const node of draftNodes) {
    treeChildren.set(node.id, []);
  }
  for (const edge of uniqueEdges) {
    const existingParent = primaryParentByNode.get(edge.targetId);
    if (!existingParent) {
      primaryParentByNode.set(edge.targetId, edge.sourceId);
      treeChildren.get(edge.sourceId)?.push(edge.targetId);
      continue;
    }
    const existingParentIndex =
      nodeIndex.get(existingParent) ?? Number.MAX_SAFE_INTEGER;
    const candidateParentIndex =
      nodeIndex.get(edge.sourceId) ?? Number.MAX_SAFE_INTEGER;
    if (candidateParentIndex < existingParentIndex) {
      treeChildren.set(
        existingParent,
        (treeChildren.get(existingParent) ?? []).filter(
          (nodeId) => nodeId !== edge.targetId,
        ),
      );
      primaryParentByNode.set(edge.targetId, edge.sourceId);
      treeChildren.get(edge.sourceId)?.push(edge.targetId);
    }
  }
  for (const [parentId, childIds] of treeChildren.entries()) {
    treeChildren.set(
      parentId,
      [...childIds].sort((left, right) => {
        return (nodeIndex.get(left) ?? 0) - (nodeIndex.get(right) ?? 0);
      }),
    );
  }

  const roots = topologicalOrder.filter(
    (nodeId) => !primaryParentByNode.has(nodeId),
  );
  if (roots.length === 0 && topologicalOrder.length > 0) {
    roots.push(topologicalOrder[0]);
  }
  roots.sort((left, right) => {
    return (nodeIndex.get(left) ?? 0) - (nodeIndex.get(right) ?? 0);
  });

  const levelByNode = new Map<string, number>();
  const levelQueue = roots.map((nodeId) => ({ nodeId, level: 0 }));
  while (levelQueue.length > 0) {
    const current = levelQueue.shift();
    if (!current) continue;
    if (levelByNode.has(current.nodeId)) continue;
    levelByNode.set(current.nodeId, current.level);
    for (const childId of treeChildren.get(current.nodeId) ?? []) {
      levelQueue.push({ nodeId: childId, level: current.level + 1 });
    }
  }
  for (const nodeId of topologicalOrder) {
    if (!levelByNode.has(nodeId)) levelByNode.set(nodeId, 0);
  }

  const rowByNode = new Map<string, number>();
  let nextLeafRow = 0;
  const assignRows = (nodeId: string): number => {
    if (rowByNode.has(nodeId)) return rowByNode.get(nodeId)!;
    const childIds = treeChildren.get(nodeId) ?? [];
    if (childIds.length === 0) {
      const row = nextLeafRow;
      nextLeafRow += 1;
      rowByNode.set(nodeId, row);
      return row;
    }
    const childRows = childIds.map((childId) => assignRows(childId));
    const averageRow =
      childRows.reduce((sum, value) => sum + value, 0) / childRows.length;
    rowByNode.set(nodeId, averageRow);
    return averageRow;
  };
  for (const rootId of roots) assignRows(rootId);
  for (const nodeId of topologicalOrder) {
    if (!rowByNode.has(nodeId)) {
      rowByNode.set(nodeId, nextLeafRow);
      nextLeafRow += 1;
    }
  }

  const levelBuckets = new Map<number, string[]>();
  for (const nodeId of topologicalOrder) {
    const level = levelByNode.get(nodeId) ?? 0;
    const nodesAtLevel = levelBuckets.get(level) ?? [];
    nodesAtLevel.push(nodeId);
    levelBuckets.set(level, nodesAtLevel);
  }
  for (const [level, nodeIds] of levelBuckets.entries()) {
    levelBuckets.set(
      level,
      [...nodeIds].sort((left, right) => {
        const leftRow = rowByNode.get(left) ?? 0;
        const rightRow = rowByNode.get(right) ?? 0;
        if (leftRow !== rightRow) return leftRow - rightRow;
        return (nodeIndex.get(left) ?? 0) - (nodeIndex.get(right) ?? 0);
      }),
    );
  }
  const orderInLevelByNode = new Map<string, number>();
  for (const nodeIds of levelBuckets.values()) {
    nodeIds.forEach((nodeId, index) => {
      orderInLevelByNode.set(nodeId, index);
    });
  }

  const startX = 120;
  const startY = 100;
  const levelXGap = 360;
  const rowYGap = 230;

  const positionedNodes: DraftLayoutNode[] = [];
  for (const node of draftNodes) {
    const level = levelByNode.get(node.id) ?? 0;
    positionedNodes.push({
      node,
      level,
      orderInLevel: orderInLevelByNode.get(node.id) ?? 0,
      incomingCount: incomingCount.get(node.id) ?? 0,
      position: {
        x: startX + level * levelXGap,
        y: startY + (rowByNode.get(node.id) ?? 0) * rowYGap,
      },
    });
  }

  positionedNodes.sort((left, right) => {
    if (left.level !== right.level) return left.level - right.level;
    if (left.orderInLevel !== right.orderInLevel) {
      return left.orderInLevel - right.orderInLevel;
    }
    return (
      (nodeIndex.get(left.node.id) ?? 0) - (nodeIndex.get(right.node.id) ?? 0)
    );
  });

  return {
    nodes: positionedNodes,
    edges: uniqueEdges,
  };
}

function buildWeekByDraftNode(
  draftLayoutNodes: DraftLayoutNode[],
  durationWeeks: number,
): Map<string, number> {
  const totalNodes = draftLayoutNodes.length;
  const normalizedDurationWeeks = Math.min(52, Math.max(1, durationWeeks));
  const weekByNodeId = new Map<string, number>();

  if (totalNodes === 0) return weekByNodeId;

  if (totalNodes === 1) {
    weekByNodeId.set(draftLayoutNodes[0].node.id, 1);
    return weekByNodeId;
  }

  draftLayoutNodes.forEach((layoutNode, index) => {
    const ratio = index / (totalNodes - 1);
    const week = 1 + Math.round(ratio * (normalizedDurationWeeks - 1));
    weekByNodeId.set(
      layoutNode.node.id,
      Math.min(normalizedDurationWeeks, Math.max(1, week)),
    );
  });

  return weekByNodeId;
}

@Injectable()
export class TreeService {
  constructor(private prisma: PrismaService) {}

  private async ensureDatabaseReady() {
    if (await this.prisma.ensureReady(true)) return;
    throw new ServiceUnavailableException(
      'Database is unavailable. Please start PostgreSQL.',
    );
  }

  async createTree(
    user: AuthUser,
    title: string,
    description?: string,
  ): Promise<Tree> {
    await this.ensureDatabaseReady();
    if (user.role !== 'teacher') {
      throw new ForbiddenException('Only teachers can create trees.');
    }
    return await this.prisma.tree.create({
      data: { title, description, ownerUserId: user.userId },
    });
  }

  async getTree(user: AuthUser, id: string): Promise<TreeWithAccess> {
    await this.ensureDatabaseReady();
    // 优化：Eager Loading 预加载权限
    const tree = await this.prisma.tree.findUnique({
      where: { id },
      include: {
        nodes: true,
        edges: true,
        course: {
          select: {
            id: true,
            ownerUserId: true,
            studentPermissions: { where: { studentUserId: user.userId } },
          },
        },
        officialForCourse: {
          select: {
            id: true,
            ownerUserId: true,
            studentPermissions: { where: { studentUserId: user.userId } },
          },
        },
      },
    });

    if (!tree) throw new NotFoundException(`Tree ${id} was not found.`);
    if (!this.canReadTree(user, tree))
      throw new ForbiddenException('You do not have access to this tree.');

    return {
      ...tree,
      accessMode: this.canWriteTree(user, tree) ? 'editable' : 'readonly', // 现在是同步方法了！
    };
  }

  async createNode(
    user: AuthUser,
    treeId: string,
    title: string,
    metadata?: Record<string, unknown>,
  ): Promise<Node> {
    await this.ensureDatabaseReady();
    await this.assertCanWriteTree(user, treeId); // 内部已优化为 1 次查询

    return await this.prisma.node.create({
      data: { title, treeId, metadata: metadata as Prisma.JsonObject },
    });
  }

  async updateNode(
    user: AuthUser,
    treeId: string,
    nodeId: string,
    payload: { title?: string; metadata?: Record<string, unknown> },
  ): Promise<Node> {
    await this.ensureDatabaseReady();
    await this.assertCanWriteTreeAndNodesExist(user, treeId, [nodeId]);

    const existingNode = await this.prisma.node.findFirst({
      where: { id: nodeId, treeId },
    });
    if (!existingNode) {
      throw new NotFoundException(`Node ${nodeId} was not found in this tree.`);
    }

    const nextTitle = payload.title?.trim() || existingNode.title;
    const updateData: Prisma.NodeUpdateInput = { title: nextTitle };
    if (payload.metadata !== undefined) {
      updateData.metadata = {
        ...asJsonObject(existingNode.metadata),
        ...payload.metadata,
      } as Prisma.JsonObject;
    }

    return this.prisma.node.update({
      where: { id: nodeId },
      data: updateData,
    });
  }

  async createEdge(
    user: AuthUser,
    treeId: string,
    sourceNodeId: string,
    targetNodeId: string,
  ): Promise<Edge> {
    await this.ensureDatabaseReady();
    await this.assertCanWriteTreeAndNodesExist(user, treeId, [
      sourceNodeId,
      targetNodeId,
    ]);

    // 优化：【一站式查询】在校验写入权限的同时，顺便确认这两个节点是否真的存在于这棵树里
    return this.prisma.$transaction(async (tx) => {
      await this.lockTreeForEdgeWrite(tx, treeId);
      await this.assertNodesExistInTree(
        treeId,
        [sourceNodeId, targetNodeId],
        tx,
      );

      const hasCycle = await this.detectCycle(
        treeId,
        sourceNodeId,
        targetNodeId,
        tx,
      );
      if (hasCycle)
        throw new BadRequestException(
          'DAG Validation Failed: Circular dependency detected.',
        );

      try {
        return await tx.edge.create({
          data: { treeId, sourceNodeId, targetNodeId },
        });
      } catch (error: unknown) {
        throw this.toEdgeWriteError(error);
      }
    });
  }

  async deleteNode(
    user: AuthUser,
    treeId: string,
    nodeId: string,
  ): Promise<{ deletedNodeId: string }> {
    await this.ensureDatabaseReady();
    await this.assertCanWriteTreeAndNodesExist(user, treeId, [nodeId]);

    await this.prisma.node.delete({ where: { id: nodeId } });
    return { deletedNodeId: nodeId };
  }

  async deleteEdge(
    user: AuthUser,
    treeId: string,
    edgeId: string,
  ): Promise<{ deletedEdgeId: string }> {
    await this.ensureDatabaseReady();
    await this.assertCanWriteTree(user, treeId);

    const edge = await this.prisma.edge.findFirst({
      where: { id: edgeId, treeId },
    });
    if (!edge)
      throw new NotFoundException(`Edge ${edgeId} was not found in this tree.`);

    await this.prisma.edge.delete({ where: { id: edge.id } });
    return { deletedEdgeId: edge.id };
  }

  async importDraft(
    user: AuthUser,
    treeId: string,
    draftId: string,
    mode: ImportDraftMode,
  ): Promise<TreeWithAccess> {
    await this.ensureDatabaseReady();
    await this.assertCanWriteTree(user, treeId);

    const normalizedMode = mode === 'replace' ? 'replace' : 'append';

    await this.prisma.$transaction(async (tx) => {
      const draft = await tx.skillTreeDraft.findUnique({
        where: { id: draftId },
      });
      if (!draft) {
        throw new NotFoundException(
          `Skill tree draft ${draftId} was not found.`,
        );
      }

      const draftNodes = parseDraftNodes(draft.nodes);
      const draftEdges = parseDraftEdges(draft.edges);
      if (draftNodes.length === 0) {
        throw new BadRequestException(
          'Cannot import a skill tree draft without nodes.',
        );
      }

      if (normalizedMode === 'replace') {
        await tx.edge.deleteMany({ where: { treeId } });
        await tx.node.deleteMany({ where: { treeId } });
      }

      const draftLayout = buildDraftTreeLayout(draftNodes, draftEdges);
      const weekByDraftNode = buildWeekByDraftNode(
        draftLayout.nodes,
        draft.durationWeeks,
      );

      const nodeIdMap = new Map<string, string>();
      for (const draftNode of draftLayout.nodes) {
        const assignedWeek = weekByDraftNode.get(draftNode.node.id) ?? 1;
        const createdNode = await tx.node.create({
          data: {
            treeId,
            title: draftNode.node.title,
            metadata: {
              label: draftNode.node.title,
              subtitle: `Week ${assignedWeek}`,
              description: draftNode.node.description,
              status: draftNode.incomingCount === 0 ? 'available' : 'locked',
              position: draftNode.position,
            } satisfies Prisma.JsonObject,
          },
        });
        nodeIdMap.set(draftNode.node.id, createdNode.id);
      }

      for (const draftEdge of draftLayout.edges) {
        const sourceNodeId = nodeIdMap.get(draftEdge.sourceId);
        const targetNodeId = nodeIdMap.get(draftEdge.targetId);
        if (!sourceNodeId || !targetNodeId || sourceNodeId === targetNodeId) {
          continue;
        }

        try {
          await tx.edge.create({
            data: { treeId, sourceNodeId, targetNodeId },
          });
        } catch (error: unknown) {
          const mappedError = this.toEdgeWriteError(error);
          if (mappedError instanceof BadRequestException) continue;
          throw mappedError;
        }
      }
    });

    return this.getTree(user, treeId);
  }

  // ==========================================
  // 高阶图算法查询 (Recursive CTE)
  // ==========================================

  private async lockTreeForEdgeWrite(
    client: PrismaWriteClient,
    treeId: string,
  ): Promise<void> {
    await client.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${treeId}, 0));
    `;
  }

  private async detectCycle(
    treeId: string,
    sourceId: string,
    targetId: string,
    client: PrismaWriteClient = this.prisma,
  ): Promise<boolean> {
    if (sourceId === targetId) return true;
    const result = await client.$queryRaw<{ exists: boolean }[]>`
      WITH RECURSIVE path_search AS (
        SELECT "targetNodeId" FROM "Edge"
        WHERE "treeId" = ${treeId} AND "sourceNodeId" = ${targetId}
        UNION ALL
        SELECT e."targetNodeId" FROM "Edge" e
        INNER JOIN path_search ps ON e."sourceNodeId" = ps."targetNodeId"
        WHERE e."treeId" = ${treeId}
      )
      SELECT EXISTS (SELECT 1 FROM path_search WHERE "targetNodeId" = ${sourceId}) as exists;
    `;
    return result[0]?.exists || false;
  }

  async getUpstreamNodes(treeId: string, nodeId: string): Promise<string[]> {
    const result = await this.prisma.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE upstream AS (
        SELECT "sourceNodeId" AS id FROM "Edge"
        WHERE "treeId" = ${treeId} AND "targetNodeId" = ${nodeId}
        UNION
        SELECT e."sourceNodeId" FROM "Edge" e
        INNER JOIN upstream u ON e."targetNodeId" = u.id
        WHERE e."treeId" = ${treeId}
      )
      SELECT id FROM upstream;
    `;
    return result.map((r) => r.id);
  }

  async getDownstreamNodes(treeId: string, nodeId: string): Promise<string[]> {
    const result = await this.prisma.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE downstream AS (
        SELECT "targetNodeId" AS id FROM "Edge"
        WHERE "treeId" = ${treeId} AND "sourceNodeId" = ${nodeId}
        UNION
        SELECT e."targetNodeId" FROM "Edge" e
        INNER JOIN downstream d ON e."sourceNodeId" = d.id
        WHERE e."treeId" = ${treeId}
      )
      SELECT id FROM downstream;
    `;
    return result.map((r) => r.id);
  }

  // ==========================================
  // 核心优化区：一站式鉴权与状态装载
  // ==========================================

  private async assertCanWriteTree(user: AuthUser, treeId: string) {
    await this.assertCanWriteTreeAndNodesExist(user, treeId, []);
  }

  /**
   * 神级优化：将 查树 + 查权限 + 查节点 合并为一个查询语句
   */
  private async assertCanWriteTreeAndNodesExist(
    user: AuthUser,
    treeId: string,
    nodeIds: string[],
    client: PrismaWriteClient = this.prisma,
  ) {
    const tree = await client.tree.findUnique({
      where: { id: treeId },
      include: {
        // 如果传入了节点ID，则顺便查出这些节点（用于判断它们是否存在）
        nodes:
          nodeIds.length > 0
            ? { where: { id: { in: nodeIds } }, select: { id: true } }
            : false,
        course: {
          select: {
            id: true,
            ownerUserId: true,
            studentPermissions: { where: { studentUserId: user.userId } },
          },
        },
        officialForCourse: {
          select: {
            id: true,
            ownerUserId: true,
            studentPermissions: { where: { studentUserId: user.userId } },
          },
        },
      },
    });

    if (!tree) throw new NotFoundException(`Tree ${treeId} was not found.`);
    if (!this.canWriteTree(user, tree))
      throw new ForbiddenException('You do not have edit access to this tree.');

    // 校验节点是否全部存在
    if (nodeIds.length > 0 && tree.nodes.length !== new Set(nodeIds).size) {
      throw new BadRequestException(
        'Cannot proceed because one or more nodes do not exist in this tree.',
      );
    }
  }

  private async assertNodesExistInTree(
    treeId: string,
    nodeIds: string[],
    client: PrismaWriteClient = this.prisma,
  ) {
    const uniqueNodeIds = [...new Set(nodeIds)];
    if (uniqueNodeIds.length === 0) return;

    const existingNodeCount = await client.node.count({
      where: { treeId, id: { in: uniqueNodeIds } },
    });

    if (existingNodeCount !== uniqueNodeIds.length) {
      throw new BadRequestException(
        'Cannot proceed because one or more nodes do not exist in this tree.',
      );
    }
  }

  private toEdgeWriteError(error: unknown) {
    if (error && typeof error === 'object' && 'code' in error) {
      const prismaError = error as { code?: unknown };
      if (prismaError.code === 'P2002')
        return new BadRequestException('This dependency edge already exists.');
      if (prismaError.code === 'P2003')
        return new BadRequestException(
          'Cannot create edge because nodes do not exist.',
        );
    }
    return error;
  }

  private canReadTree(user: AuthUser, tree: TreeAccessContext): boolean {
    if (tree.ownerUserId === user.userId) return true;
    if (
      user.role === 'student' &&
      tree.treeType === 'official' &&
      tree.isPublic
    )
      return true;
    if (user.role === 'teacher' && tree.course?.ownerUserId === user.userId)
      return true;
    return false;
  }

  /**
   * 优化：现在这是一个纯内存同步计算，无 N+1 风险
   */
  private canWriteTree(user: AuthUser, tree: TreeAccessContext): boolean {
    if (
      user.role === 'teacher' &&
      tree.treeType === 'official' &&
      tree.ownerUserId === user.userId
    )
      return true;
    if (
      user.role === 'student' &&
      tree.treeType === 'personal' &&
      tree.ownerUserId === user.userId
    )
      return true;

    if (user.role !== 'student' || tree.treeType !== 'official') return false;

    // 直接从预加载的关系中读取权限，不再调用 Prisma
    const permissions =
      tree.course?.studentPermissions ||
      tree.officialForCourse?.studentPermissions ||
      [];
    return (
      permissions.length > 0 && permissions[0].canEditOfficialTree === true
    );
  }
}
