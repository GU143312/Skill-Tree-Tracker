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
  type GraphAccess,
  learnerInclude,
  learningStates,
  lockGraph,
  requireDirectEditing,
} from './graph-state';
import { recentLessons, recommend } from '../learning/recommendation';
import { previewOutline, readOutline } from './outline';
import { layoutDraft } from './layout';
import {
  checkPrerequisiteWeek,
  parseNodeInput,
  type NodePatch,
} from './node-input';
import {
  archiveGraph,
  captureGraph,
  graphImpact,
  restoreGraph,
  restoreTarget,
  restoreImpact,
  lastPublishedLesson,
  requireLesson,
  describeRestore,
  touchStudyImpact,
  verifyImpact,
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
        const order = (node: { metadata: Prisma.JsonValue }) =>
          Number(
            asMetadata(node.metadata).lessonOrder ?? Number.MAX_SAFE_INTEGER,
          );
        tree.nodes.sort((a, b) => order(a) - order(b));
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
          studio: tree.treeType === 'official' && !!tree.course?.studio,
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
    work: (
      tx: Prisma.TransactionClient,
      tree: Tree & GraphAccess,
    ) => Promise<T>,
    expectedRevision?: number,
    kind: 'content' | 'layout' | 'restore' | 'checkpoint' = 'content',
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
        if (kind === 'content') requireDirectEditing(tree);
        const result = await work(tx, tree);
        await bumpGraph(tx, treeId, kind === 'content' || kind === 'restore');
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
    const patch = parseNodeInput(payload);
    return this.write(
      user,
      treeId,
      async (tx) => {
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
          checkRevision(
            input.patch.expectedEditRevision,
            existing.editRevision,
          );
        if (input.position)
          checkRevision(
            input.patch.expectedPositionRevision,
            existing.positionRevision,
          );
        const week = input.patch.metadata?.week;
        if (
          typeof week === 'number' &&
          week !== asMetadata(existing.metadata).week
        ) {
          const links = await tx.edge.findMany({
            where: {
              treeId,
              OR: [{ sourceNodeId: nodeId }, { targetNodeId: nodeId }],
            },
            select: {
              sourceNodeId: true,
              sourceNode: { select: { metadata: true } },
              targetNode: { select: { metadata: true } },
            },
          });
          for (const link of links) {
            if (link.sourceNodeId === nodeId)
              checkPrerequisiteWeek(
                week,
                asMetadata(link.targetNode.metadata).week,
              );
            else
              checkPrerequisiteWeek(
                asMetadata(link.sourceNode.metadata).week,
                week,
              );
          }
        }
        return tx.node.update({
          where: { id: nodeId },
          omit: { quizPresentation: true },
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
      },
      undefined,
      patch.content ? 'content' : 'layout',
    );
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
      const ends = await tx.node.findMany({
        where: {
          treeId,
          archivedAt: null,
          id: { in: [sourceNodeId, targetNodeId] },
        },
        select: { id: true, metadata: true },
      });
      if (ends.length !== 2)
        throw new BadRequestException(
          'Cannot proceed because one or more nodes do not exist in this tree.',
        );
      const weeks = new Map(
        ends.map((n) => [n.id, asMetadata(n.metadata).week]),
      );
      checkPrerequisiteWeek(weeks.get(sourceNodeId), weeks.get(targetNodeId));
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
    impactToken?: string,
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
        if (!Number.isInteger(expectedRevision))
          throw new ConflictException(
            'Refresh the impact before removing a lesson.',
          );
        verifyImpact(impact, impactToken, tree.revision);
        if (await lastPublishedLesson(tx, tree, nodeId))
          throw new ConflictException(
            '不能删除公开课的最后一节课。请先添加替代课节或撤回发布。 · Add a replacement lesson or unpublish the course first.',
          );
        await captureGraph(
          tx,
          treeId,
          user.userId,
          'before-delete',
          tree.revision,
          false,
          tree.syllabus,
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
      await touchStudyImpact(tx, [nodeId]);
      return { nodeStatus: 'mastered', unlockedNodeIds };
    });
  }

  async impact(user: AuthUser, treeId: string, nodeId?: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const tree = await this.access(tx, user, treeId);
        if (!canEdit(user, tree)) throw new ForbiddenException();
        return {
          ...(await graphImpact(tx, treeId, nodeId)),
          ...(nodeId
            ? {
                lastPublishedLesson: await lastPublishedLesson(
                  tx,
                  tree,
                  nodeId,
                ),
              }
            : {}),
          revision: tree.revision,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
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
    return this.write(
      user,
      treeId,
      (tx, tree) => {
        if (user.userId !== tree.ownerUserId) throw new ForbiddenException();
        return captureGraph(
          tx,
          treeId,
          user.userId,
          name.trim().slice(0, 100),
          tree.revision,
          false,
          tree.syllabus,
        );
      },
      undefined,
      'checkpoint',
    );
  }

  async previewRestore(user: AuthUser, treeId: string, snapshotId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const tree = await this.access(tx, user, treeId);
        if (user.userId !== tree.ownerUserId) throw new ForbiddenException();
        const target = await restoreTarget(tx, tree, snapshotId);
        const changes = await describeRestore(
          tx,
          treeId,
          target,
          tree.syllabus,
        );
        return {
          changes,
          impact: await restoreImpact(tx, treeId, snapshotId, tree.revision),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  async restore(
    user: AuthUser,
    treeId: string,
    snapshotId: string,
    expectedRevision: number,
    impactToken?: string,
  ) {
    if (!Number.isInteger(expectedRevision))
      throw new BadRequestException('Revision is required.');
    await this.write(
      user,
      treeId,
      async (tx, tree) => {
        if (user.userId !== tree.ownerUserId) throw new ForbiddenException();
        const target = await restoreTarget(tx, tree, snapshotId);
        const confirmed = await restoreImpact(
          tx,
          treeId,
          snapshotId,
          tree.revision,
        );
        if (!impactToken || confirmed.impactToken !== impactToken)
          throw new ConflictException(
            '目标版本或学习记录已变化。请重新预览目标版本。 · Preview this version again before restoring.',
          );
        await captureGraph(
          tx,
          treeId,
          user.userId,
          'before-restore',
          tree.revision,
          false,
          tree.syllabus,
        );
        await restoreGraph(
          tx,
          treeId,
          target,
          tree.treeType === 'official' && !!tree.course?.studio,
        );
      },
      expectedRevision,
      'restore',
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
    impactToken?: string,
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
        if (mode === 'replace') requireLesson(tree, layout.nodes.length);
        if (mode === 'replace')
          verifyImpact(
            await graphImpact(tx, treeId),
            impactToken,
            tree.revision,
          );
        await captureGraph(
          tx,
          treeId,
          user.userId,
          mode === 'replace' ? 'before-replace' : 'before-append',
          tree.revision,
          false,
          tree.syllabus,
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
                week: item.week,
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
