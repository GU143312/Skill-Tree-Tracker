import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { Prisma, type Tree } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import {
  asMetadata,
  bumpGraph,
  canEdit,
  canRead,
  checkRevision,
  completeNode,
  eligibleGraph,
  graphAccess,
  learnerInclude,
  learningStates,
  lockGraph,
} from './graph-state';
import { recentLessons, recommend } from '../learning/recommendation';
import { previewOutline, readOutline } from './outline';
import { layoutDraft } from './layout';
import { parseNodeInput, type NodePatch } from './node-input';
import {
  archiveGraph,
  captureGraph,
  graphImpact,
  restoreGraph,
} from './snapshots';

@Injectable()
export class TreeService {
  constructor(private readonly prisma: PrismaService) {}

  private async ensureDatabaseReady() {
    if (!(await this.prisma.ensureReady(true)))
      throw new ServiceUnavailableException('Database is unavailable.');
  }

  async createTree(user: AuthUser, title: string, description?: string) {
    await this.ensureDatabaseReady();
    if (user.role !== 'teacher')
      throw new ForbiddenException('Only teachers can create trees.');
    if (typeof title !== 'string' || !title.trim())
      throw new BadRequestException('Title is required.');
    return this.prisma.tree.create({
      data: { title: title.trim(), description, ownerUserId: user.userId },
    });
  }

  private async access(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ) {
    const tree = await tx.tree.findUnique({
      where: { id },
      include: graphAccess(user.userId),
    });
    if (!tree) throw new NotFoundException('Tree not found.');
    if (!canRead(user, tree))
      throw new ForbiddenException('You do not have access to this tree.');
    return tree;
  }

  async version(user: AuthUser, id: string) {
    const tree = await this.access(this.prisma, user, id);
    return {
      revision: tree.revision,
      accessMode: canEdit(user, tree) ? 'editable' : 'readonly',
    };
  }

  async getTree(user: AuthUser, id: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const tree = await tx.tree.findUnique({
          where: { id },
          include: {
            ...graphAccess(user.userId),
            ...learnerInclude(user.userId),
            goals: { where: { userId: user.userId }, select: { nodeId: true } },
          },
        });
        if (!tree) throw new NotFoundException('Tree not found.');
        if (!canRead(user, tree))
          throw new ForbiddenException('You do not have access to this tree.');
        const states = learningStates(tree.nodes, tree.edges);
        const editable = canEdit(user, tree);
        const guidance =
          user.role === 'student'
            ? recommend(
                tree.nodes,
                tree.edges,
                states,
                tree.goals?.[0]?.nodeId,
                tree.nodes.length
                  ? await recentLessons(tx, id, user.userId)
                  : new Map<string, number>(),
              )
            : undefined;
        return {
          id: tree.id,
          title: tree.title,
          description: tree.description,
          ownerUserId: tree.ownerUserId,
          treeType: tree.treeType,
          courseId: tree.courseId,
          isPublic: tree.isPublic,
          parentTreeId: tree.parentTreeId,
          revision: tree.revision,
          updatedAt: tree.updatedAt,
          createdAt: tree.createdAt,
          accessMode: editable ? 'editable' : 'readonly',
          guidance,
          edges: tree.edges,
          nodes: tree.nodes.map((n) => {
            const state = states.get(n.id)!;
            return {
              id: n.id,
              title: n.title,
              treeId: n.treeId,
              createdAt: n.createdAt,
              updatedAt: n.updatedAt,
              editRevision: n.editRevision,
              positionRevision: n.positionRevision,
              manualLocked: n.manualLocked,
              quizVersion: n.quizVersion,
              ...(user.role === 'teacher'
                ? {
                    pendingVersion: n.pendingVersion,
                    reviewedCount: n.assessmentQuestions.filter(
                      (q) => q.version === n.pendingVersion,
                    ).length,
                    keepMastery: n.keepMastery,
                  }
                : {}),
              ...state,
              metadata: {
                ...asMetadata(n.metadata),
                label: n.title,
                status: state.status,
              },
            };
          }),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async write<T>(
    user: AuthUser,
    treeId: string,
    work: (tx: Prisma.TransactionClient, tree: Tree) => Promise<T>,
    expectedRevision?: number,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockGraph(tx, treeId);
        const tree = await this.access(tx, user, treeId);
        if (!canEdit(user, tree))
          throw new ForbiddenException(
            'You do not have edit access to this tree.',
          );
        checkRevision(expectedRevision, tree.revision);
        const result = await work(tx, tree);
        await bumpGraph(tx, treeId);
        return result;
      },
      { timeout: 15000 },
    );
  }

  async createNode(
    user: AuthUser,
    treeId: string,
    title: string,
    metadata?: Record<string, unknown>,
    manualLocked = false,
  ) {
    const input = parseNodeInput({ title, metadata, manualLocked });
    if (!input.title) throw new BadRequestException('Title is required.');
    if (manualLocked && user.role !== 'teacher')
      throw new ForbiddenException('Only teachers can lock a node.');
    return this.write(user, treeId, (tx) =>
      tx.node.create({
        data: {
          title: input.title!,
          metadata: input.metadata,
          manualLocked,
          treeId,
        },
      }),
    );
  }

  async updateNode(
    user: AuthUser,
    treeId: string,
    nodeId: string,
    payload: NodePatch,
  ) {
    return this.write(user, treeId, async (tx) => {
      const existing = await tx.node.findFirst({
        where: { id: nodeId, treeId, archivedAt: null },
      });
      if (!existing) throw new NotFoundException('Node not found.');
      const input = parseNodeInput(payload, existing.metadata);
      if (!input.content && !input.position)
        throw new BadRequestException('No editable fields supplied.');
      if (input.patch.manualLocked !== undefined && user.role !== 'teacher')
        throw new ForbiddenException('Only teachers can lock a node.');
      // Old clients used to send a complete, potentially stale node when moving.
      if (
        input.content &&
        input.position &&
        (input.patch.expectedEditRevision === undefined ||
          input.patch.expectedPositionRevision === undefined)
      )
        throw new ConflictException(
          'Send separate position and text updates, or provide both revisions.',
        );
      if (input.content)
        checkRevision(input.patch.expectedEditRevision, existing.editRevision);
      if (input.position)
        checkRevision(
          input.patch.expectedPositionRevision,
          existing.positionRevision,
        );
      return tx.node.update({
        where: { id: nodeId },
        data: {
          ...(input.title ? { title: input.title } : {}),
          ...(input.patch.manualLocked !== undefined
            ? { manualLocked: input.patch.manualLocked }
            : {}),
          ...(input.content ? { editRevision: { increment: 1 } } : {}),
          ...(input.position ? { positionRevision: { increment: 1 } } : {}),
          metadata: input.metadata,
        },
      });
    });
  }

  async createEdge(
    user: AuthUser,
    treeId: string,
    sourceNodeId: string,
    targetNodeId: string,
  ) {
    return this.write(user, treeId, async (tx) => {
      if (
        typeof sourceNodeId !== 'string' ||
        typeof targetNodeId !== 'string' ||
        sourceNodeId === targetNodeId
      )
        throw new BadRequestException(
          'DAG Validation Failed: Circular dependency detected.',
        );
      const count = await tx.node.count({
        where: {
          treeId,
          archivedAt: null,
          id: { in: [sourceNodeId, targetNodeId] },
        },
      });
      if (count !== 2)
        throw new BadRequestException(
          'Cannot proceed because one or more nodes do not exist in this tree.',
        );
      if (await this.detectCycle(treeId, sourceNodeId, targetNodeId, tx))
        throw new BadRequestException(
          'DAG Validation Failed: Circular dependency detected.',
        );
      try {
        return await tx.edge.create({
          data: { treeId, sourceNodeId, targetNodeId },
        });
      } catch (e) {
        throw this.toEdgeWriteError(e);
      }
    });
  }

  async deleteEdge(user: AuthUser, treeId: string, edgeId: string) {
    return this.write(user, treeId, async (tx) => {
      const edge = await tx.edge.findFirst({ where: { id: edgeId, treeId } });
      if (!edge)
        throw new NotFoundException(
          `Edge ${edgeId} was not found in this tree.`,
        );
      await tx.edge.delete({ where: { id: edge.id } });
      return { deletedEdgeId: edge.id };
    });
  }

  async deleteNode(
    user: AuthUser,
    treeId: string,
    nodeId: string,
    expectedRevision?: number,
  ) {
    return this.write(
      user,
      treeId,
      async (tx, tree) => {
        const impact = await graphImpact(tx, treeId, nodeId);
        if (!impact.nodes) throw new NotFoundException('Node not found.');
        if (
          user.userId !== tree.ownerUserId &&
          (impact.questions || impact.completions || impact.attempts)
        )
          throw new ForbiddenException(
            'Only the owner can retire an assessed node.',
          );
        await captureGraph(
          tx,
          treeId,
          user.userId,
          'before-delete',
          tree.revision,
        );
        await tx.edge.deleteMany({
          where: {
            treeId,
            OR: [{ sourceNodeId: nodeId }, { targetNodeId: nodeId }],
          },
        });
        await tx.node.update({
          where: { id: nodeId },
          data: { archivedAt: new Date() },
        });
        return { deletedNodeId: nodeId };
      },
      expectedRevision,
    );
  }

  async complete(
    user: AuthUser,
    treeId: string,
    nodeId: string,
    version: number,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await lockGraph(tx, treeId);
      await this.access(tx, user, treeId);
      if (user.role !== 'student')
        throw new ForbiddenException('Only learners track completion.');
      const before = await eligibleGraph(tx, treeId, nodeId, user.userId);
      const current = before.graph.nodes.find((n) => n.id === nodeId)!;
      if (!Number.isInteger(version) || current.quizVersion !== version)
        throw new ConflictException('The lesson has changed.');
      if (before.current.questionCount)
        throw new BadRequestException(
          'Please answer the published assessment.',
        );
      const unlockedNodeIds = await completeNode(
        tx,
        user.userId,
        nodeId,
        current.quizVersion,
        'self',
        before,
      );
      return { nodeStatus: 'mastered', unlockedNodeIds };
    });
  }

  async impact(user: AuthUser, treeId: string, nodeId?: string) {
    const tree = await this.access(this.prisma, user, treeId);
    if (!canEdit(user, tree)) throw new ForbiddenException();
    return {
      ...(await graphImpact(this.prisma, treeId, nodeId)),
      revision: tree.revision,
    };
  }

  async history(user: AuthUser, treeId: string) {
    const tree = await this.access(this.prisma, user, treeId);
    if (user.userId !== tree.ownerUserId) throw new ForbiddenException();
    return this.prisma.treeSnapshot.findMany({
      where: { treeId },
      select: { id: true, name: true, revision: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async checkpoint(user: AuthUser, treeId: string, name: string) {
    if (typeof name !== 'string' || !name.trim())
      throw new BadRequestException('A version name is required.');
    return this.write(user, treeId, (tx, tree) => {
      if (user.userId !== tree.ownerUserId) throw new ForbiddenException();
      return captureGraph(
        tx,
        treeId,
        user.userId,
        name.trim().slice(0, 100),
        tree.revision,
      );
    });
  }

  async restore(
    user: AuthUser,
    treeId: string,
    snapshotId: string,
    expectedRevision: number,
  ) {
    if (!Number.isInteger(expectedRevision))
      throw new BadRequestException('Revision is required.');
    await this.write(
      user,
      treeId,
      async (tx, tree) => {
        if (user.userId !== tree.ownerUserId) throw new ForbiddenException();
        await captureGraph(
          tx,
          treeId,
          user.userId,
          'before-restore',
          tree.revision,
        );
        await restoreGraph(tx, treeId, snapshotId);
      },
      expectedRevision,
    );
    return this.getTree(user, treeId);
  }

  async previewDraft(
    user: AuthUser,
    treeId: string,
    draftId: string,
    edits?: unknown,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const tree = await this.access(tx, user, treeId);
        if (tree.ownerUserId !== user.userId || user.role !== 'teacher')
          throw new ForbiddenException();
        const report = await previewOutline(
          tx,
          treeId,
          user.userId,
          draftId,
          edits,
        );
        return {
          ...report,
          impact: { ...report.impact, revision: tree.revision },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async importDraft(
    user: AuthUser,
    treeId: string,
    draftId: string,
    mode: 'append' | 'replace',
    expectedRevision?: number,
    edits?: unknown,
  ) {
    if (mode === 'replace' && !Number.isInteger(expectedRevision))
      throw new BadRequestException(
        'Review the impact and provide a revision before replacing a graph.',
      );
    if (mode !== 'append' && mode !== 'replace')
      throw new BadRequestException('Select append or replace.');
    await this.write(
      user,
      treeId,
      async (tx, tree) => {
        if (tree.ownerUserId !== user.userId || user.role !== 'teacher')
          throw new ForbiddenException();
        const draft = await readOutline(tx, user.userId, draftId, edits);
        const existing =
          mode === 'append'
            ? await tx.node.findMany({
                where: { treeId, archivedAt: null },
                select: { metadata: true },
              })
            : [];
        const layout = layoutDraft(draft, existing);
        await captureGraph(
          tx,
          treeId,
          user.userId,
          mode === 'replace' ? 'before-replace' : 'before-append',
          tree.revision,
        );
        if (mode === 'replace') await archiveGraph(tx, treeId);
        const ids = new Map<string, string>();
        for (const item of layout.nodes) {
          const node = await tx.node.create({
            data: {
              title: item.title,
              treeId,
              metadata: {
                label: item.title,
                subtitle: `Week ${item.week}`,
                description: item.description,
                position: item.position,
              },
            },
          });
          ids.set(item.id, node.id);
        }
        for (const e of layout.edges) {
          await tx.edge.create({
            data: {
              treeId,
              sourceNodeId: ids.get(e.sourceId)!,
              targetNodeId: ids.get(e.targetId)!,
            },
          });
        }
      },
      expectedRevision,
    );
    return this.getTree(user, treeId);
  }

  private async detectCycle(
    treeId: string,
    sourceId: string,
    targetId: string,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<boolean> {
    if (sourceId === targetId) return true;
    const result = await client.$queryRaw<{ exists: boolean }[]>`
      WITH RECURSIVE path_search AS (
        SELECT "targetNodeId" FROM "Edge"
        WHERE "treeId" = ${treeId} AND "sourceNodeId" = ${targetId}
        UNION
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
}
