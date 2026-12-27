import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { asMetadata, type GraphAccess } from './graph-state';
import { isDeepStrictEqual } from 'node:util';
import { presentationSchema } from '../design/presentation';
import { materialSchema } from '../design/document';
import { answerChoices } from '../assessment/quiz-integrity';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

export const storedGraph = z.object({
  syllabus: z.record(z.string(), z.unknown()).nullable().optional(),
  nodes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      metadata: z.record(z.string(), z.unknown()).nullable(),
      manualLocked: z.boolean(),
      quizVersion: z.number().int(),
      quizPresentation: presentationSchema.nullish(),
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
  reuse = false,
  syllabus?: Prisma.JsonValue,
) {
  const nodes = await tx.node.findMany({
    where: { treeId, archivedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      title: true,
      metadata: true,
      manualLocked: true,
      quizVersion: true,
      quizPresentation: true,
      pendingVersion: true,
      keepMastery: true,
    },
  });
  const edges = await tx.edge.findMany({
    where: { treeId },
    orderBy: [{ sourceNodeId: 'asc' }, { targetNodeId: 'asc' }],
    select: { sourceNodeId: true, targetNodeId: true },
  });
  const data = { nodes, edges, ...(syllabus ? { syllabus } : {}) };
  if (reuse) {
    const same = await tx.treeSnapshot.findFirst({
      where: { treeId, data: { equals: data } },
      select: { id: true, name: true, revision: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    if (same) return same;
  }
  return tx.treeSnapshot.create({
    data: {
      treeId,
      createdBy: creator,
      name,
      revision,
      data,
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

export function publishedCourse(tree: GraphAccess) {
  return tree.treeType === 'official' && tree.course?.status === 'published';
}
export async function lastPublishedLesson(
  tx: Prisma.TransactionClient,
  tree: GraphAccess,
  nodeId: string,
) {
  return (
    publishedCourse(tree) &&
    !(await tx.node.findFirst({
      where: { treeId: tree.id, archivedAt: null, id: { not: nodeId } },
      select: { id: true },
    }))
  );
}
export function requireLesson(tree: GraphAccess, count: number) {
  if (publishedCourse(tree) && count < 1)
    throw new BadRequestException(
      '公开课至少需要一节课。请先撤回发布，或选择有课节的版本。 · A published course needs a lesson. Unpublish first or choose a non-empty version.',
    );
}

export async function restoreTarget(
  tx: Prisma.TransactionClient,
  tree: GraphAccess,
  snapshotId: string,
) {
  const record = await tx.treeSnapshot.findFirst({
    where: { id: snapshotId, treeId: tree.id },
    select: { data: true },
  });
  if (!record) throw new NotFoundException('Saved version not found.');
  const data = storedGraph.parse(record.data);
  requireLesson(tree, data.nodes.length);
  if (tree.treeType === 'official' && tree.course?.studio)
    await checkRestorable(tx, tree.id, data);
  return data;
}

// Snapshot data is server-generated. Reuse the original node and question IDs
// so all attempts remain attached to their original quiz, even after a rollback.
export async function restoreGraph(
  tx: Prisma.TransactionClient,
  treeId: string,
  data: Saved,
  staged = false,
) {
  await archiveGraph(tx, treeId);
  await tx.tree.update({
    where: { id: treeId },
    data: {
      syllabus: (data.syllabus as Prisma.InputJsonObject) ?? Prisma.DbNull,
    },
  });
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
    const resume = !staged && open.has(node.id + ':' + node.pendingVersion);
    await tx.node.update({
      where: { id: node.id, treeId },
      data: {
        title: node.title,
        metadata: (node.metadata as Prisma.InputJsonObject) ?? Prisma.DbNull,
        archivedAt: null,
        manualLocked: node.manualLocked,
        quizVersion: node.quizVersion,
        quizPresentation: node.quizPresentation ?? Prisma.DbNull,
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

// Called under the graph lock for changes a teacher should reconsider before
// retiring a lesson. Read-only visits intentionally do not invalidate a preview.
type Saved = z.infer<typeof storedGraph>;
async function checkRestorable(
  tx: Prisma.TransactionClient,
  treeId: string,
  data: Saved,
) {
  const invalid = () =>
    new BadRequestException(
      '该快照不符合发布要求，请选择有效的课程版本。 · Choose a valid non-empty course version.',
    );
  if (!data.nodes.length) throw invalid();
  const questions = await tx.assessmentQuestion.findMany({
    where: {
      node: { treeId },
      status: 'approved',
      OR: data.nodes.map((n) => ({ nodeId: n.id, version: n.quizVersion })),
    },
    select: { nodeId: true, correctOptionIndex: true, options: true },
  });
  const quizNodes = new Set(questions.map((q) => q.nodeId));
  const refs = new Map(data.nodes.map((n) => [n.id, n]));
  const keys = new Set<string>();
  for (const n of data.nodes) {
    if (!n.title.trim()) throw invalid();
    if (n.metadata?.lesson) {
      const m = materialSchema.safeParse(n.metadata.lesson);
      if (
        !m.success ||
        keys.has(m.data.key) ||
        (m.data.type === 'quiz') !== quizNodes.has(n.id)
      )
        throw invalid();
      keys.add(m.data.key);
    }
  }
  for (const q of questions)
    if (
      !answerChoices.safeParse(q.options).success ||
      q.correctOptionIndex < 0 ||
      q.correctOptionIndex > 3
    )
      throw invalid();
  const parents = new Map<string, string[]>();
  for (const e of data.edges) {
    const a = refs.get(e.sourceNodeId),
      b = refs.get(e.targetNodeId);
    if (!a || !b) throw invalid();
    const from = a.metadata?.week,
      to = b.metadata?.week;
    if (typeof from === 'number' && typeof to === 'number' && from > to)
      throw invalid();
    const prior = parents.get(b.id) ?? [];
    if (prior.includes(a.id)) throw invalid();
    parents.set(b.id, [...prior, a.id]);
  }
  const seen = new Set<string>(),
    stack = new Set<string>();
  function visit(k: string) {
    if (stack.has(k)) throw invalid();
    if (seen.has(k)) return;
    stack.add(k);
    for (const parent of parents.get(k) ?? []) visit(parent);
    stack.delete(k);
    seen.add(k);
  }
  for (const id of refs.keys()) visit(id);
}
export async function describeRestore(
  tx: Prisma.TransactionClient,
  treeId: string,
  target: Saved,
  syllabus: Prisma.JsonValue,
) {
  const live = await tx.node.findMany({
    where: { treeId, archivedAt: null },
    select: {
      title: true,
      id: true,
      quizVersion: true,
      quizPresentation: true,
      metadata: true,
      manualLocked: true,
    },
  });
  const links = await tx.edge.findMany({
    where: { treeId },
    select: { sourceNodeId: true, targetNodeId: true },
  });
  const edges = (list: Saved['edges'], nodeId: string) =>
    list
      .filter((e) => e.targetNodeId === nodeId)
      .map((e) => e.sourceNodeId)
      .sort()
      .join('|');
  const current = new Map(live.map((n) => [n.id, n]));
  const changes: {
    title: string;
    kinds: string[];
    from?: number;
    to?: number;
  }[] = [];
  for (const n of target.nodes) {
    const old = current.get(n.id);
    current.delete(n.id);
    const kinds: string[] = [];
    if (!old) kinds.push('reactivate');
    else {
      if (n.title !== old.title || old.manualLocked !== n.manualLocked)
        kinds.push('lesson');
      if (n.quizVersion !== old.quizVersion) kinds.push('quiz');
      else if (
        !isDeepStrictEqual(old.quizPresentation, n.quizPresentation ?? null)
      )
        kinds.push('feedback');
      const { position: before, ...oldContent } = asMetadata(old.metadata);
      const { position: after, ...newContent } = n.metadata ?? {};
      if (JSON.stringify(oldContent) !== JSON.stringify(newContent))
        kinds.push('material');
      if (JSON.stringify(before) !== JSON.stringify(after))
        kinds.push('layout');
      if (edges(links, n.id) !== edges(target.edges, n.id)) kinds.push('links');
    }
    if (kinds.length)
      changes.push({
        title: n.title,
        kinds,
        from: old?.quizVersion,
        to: n.quizVersion,
      });
  }
  for (const old of current.values())
    changes.push({ title: old.title, kinds: ['retire'] });
  if (JSON.stringify(target.syllabus ?? null) !== JSON.stringify(syllabus))
    changes.push({ title: '', kinds: ['syllabus'] });
  return changes;
}
export async function touchStudyImpact(
  tx: Prisma.TransactionClient,
  ids: string[],
) {
  // Do not update the public lesson's updatedAt timestamp for private activity.
  if (ids.length)
    await tx.$executeRaw`UPDATE "Node" SET "impactRevision"="impactRevision"+1 WHERE id IN (${Prisma.join(ids)})`;
}

export async function graphImpact(
  tx: Prisma.TransactionClient,
  treeId: string,
  nodeId?: string,
) {
  const node = { treeId, archivedAt: null, ...(nodeId ? { id: nodeId } : {}) };
  const affected = await tx.node.findMany({
    where: node,
    select: { id: true, impactRevision: true },
    orderBy: { id: 'asc' },
  });
  const nodes = affected.length;
  const questions = nodes
    ? await tx.assessmentQuestion.count({ where: { node } })
    : 0;
  const attempts = nodes
    ? await tx.assessmentAttempt.count({ where: { node } })
    : 0;
  const completions = nodes
    ? await tx.learningCompletion.count({ where: { node } })
    : 0;
  const impactToken = createHash('sha256')
    .update(
      JSON.stringify([
        treeId,
        nodeId,
        affected,
        questions,
        attempts,
        completions,
      ]),
    )
    .digest('hex');
  // Never reveal whether a particular student has private notes or a goal.
  return {
    nodes,
    questions,
    attempts,
    completions,
    impactToken,
    mayHideStudyData: nodes > 0,
  };
}

// Confirmation belongs to one operation and snapshot, including an empty source tree.
export async function restoreImpact(
  tx: Prisma.TransactionClient,
  treeId: string,
  snapshotId: string,
  revision: number,
) {
  const impact = await graphImpact(tx, treeId);
  const impactToken = createHash('sha256')
    .update(
      JSON.stringify([
        'restore',
        treeId,
        snapshotId,
        revision,
        impact.impactToken,
      ]),
    )
    .digest('hex');
  return { ...impact, revision, impactToken };
}

export function verifyImpact(
  impact: Awaited<ReturnType<typeof graphImpact>>,
  token: string | undefined,
  revision: number,
) {
  if ((impact.nodes || token !== undefined) && impact.impactToken !== token)
    throw new ConflictException({
      message:
        'Learning records changed. Review the impact again before confirming.',
      impact: { ...impact, revision },
    });
}
