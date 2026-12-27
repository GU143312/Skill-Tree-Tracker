import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

const storedGraph = z.object({
  nodes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      metadata: z.record(z.string(), z.unknown()).nullable(),
      manualLocked: z.boolean(),
      quizVersion: z.number().int(),
      pendingVersion: z.number().int().nullable().optional(),
      keepMastery: z.boolean().optional(),
    }),
  ),
  edges: z.array(
    z.object({ sourceNodeId: z.string(), targetNodeId: z.string() }),
  ),
});

export async function captureGraph(
  tx: Prisma.TransactionClient,
  treeId: string,
  creator: string,
  name: string,
  revision: number,
) {
  const nodes = await tx.node.findMany({
    where: { treeId, archivedAt: null },
    select: {
      id: true,
      title: true,
      metadata: true,
      manualLocked: true,
      quizVersion: true,
      pendingVersion: true,
      keepMastery: true,
    },
  });
  const edges = await tx.edge.findMany({
    where: { treeId },
    select: { sourceNodeId: true, targetNodeId: true },
  });
  return tx.treeSnapshot.create({
    data: {
      treeId,
      createdBy: creator,
      name,
      revision,
      data: { nodes, edges },
    },
    select: { id: true, name: true, revision: true, createdAt: true },
  });
}

export async function archiveGraph(
  tx: Prisma.TransactionClient,
  treeId: string,
) {
  await tx.edge.deleteMany({ where: { treeId } });
  await tx.node.updateMany({
    where: { treeId, archivedAt: null },
    data: { archivedAt: new Date() },
  });
}

// Snapshot data is server-generated. Reuse the original node and question IDs
// so all attempts remain attached to their original quiz, even after a rollback.
export async function restoreGraph(
  tx: Prisma.TransactionClient,
  treeId: string,
  snapshotId: string,
) {
  const snapshot = await tx.treeSnapshot.findFirst({
    where: { id: snapshotId, treeId },
  });
  if (!snapshot) throw new NotFoundException('Saved version not found.');
  const data = storedGraph.parse(snapshot.data);
  await archiveGraph(tx, treeId);
  // Never re-open a fully approved historical edition as a draft. An unfinished
  // review can be resumed after deleting a node or replacing the graph.
  const pending = data.nodes.filter((n) => n.pendingVersion != null);
  const drafts = pending.length
    ? await tx.assessmentQuestion.findMany({
        where: { status: 'draft', nodeId: { in: pending.map((n) => n.id) } },
        select: { nodeId: true, version: true },
        distinct: ['nodeId', 'version'],
      })
    : [];
  const open = new Set(drafts.map((q) => q.nodeId + ':' + q.version));
  for (const node of data.nodes) {
    const resume = open.has(node.id + ':' + node.pendingVersion);
    await tx.node.update({
      where: { id: node.id, treeId },
      data: {
        title: node.title,
        metadata: (node.metadata as Prisma.InputJsonObject) ?? Prisma.DbNull,
        archivedAt: null,
        manualLocked: node.manualLocked,
        quizVersion: node.quizVersion,
        pendingVersion: resume ? node.pendingVersion : null,
        keepMastery: resume && !!node.keepMastery,
        editRevision: { increment: 1 },
        positionRevision: { increment: 1 },
      },
    });
  }
  if (data.edges.length)
    await tx.edge.createMany({
      data: data.edges.map((edge) => ({ ...edge, treeId })),
    });
}

export async function graphImpact(
  tx: Prisma.TransactionClient,
  treeId: string,
  nodeId?: string,
) {
  const node = { treeId, archivedAt: null, ...(nodeId ? { id: nodeId } : {}) };
  const [nodes, questions, attempts, completions] = await Promise.all([
    tx.node.count({ where: node }),
    tx.assessmentQuestion.count({ where: { node } }),
    tx.assessmentAttempt.count({ where: { node } }),
    tx.learningCompletion.count({ where: { node } }),
  ]);
  return { nodes, questions, attempts, completions };
}
