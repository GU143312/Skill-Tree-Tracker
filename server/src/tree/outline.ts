import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { layoutDraft } from './layout';
import { graphImpact } from './snapshots';

const editsSchema = z
  .object({
    nodes: z
      .array(
        z
          .object({
            id: z.string().min(1),
            title: z.string().trim().min(1).max(200),
            description: z.string().trim().max(5000),
          })
          .strict(),
      )
      .min(1)
      .max(30),
    edges: z
      .array(z.object({ sourceId: z.string(), targetId: z.string() }).strict())
      .max(60),
  })
  .strict();

// Never trust a preview sent back by the client. Rebuild the schedule from
// the author's immutable draft and its proposed changes inside the import.
export async function readOutline(
  tx: Prisma.TransactionClient,
  author: string,
  draftId: string,
  edits?: unknown,
) {
  if (typeof draftId !== 'string' || !draftId)
    throw new BadRequestException('A draft ID is required.');
  const source = await tx.skillTreeDraft.findUnique({ where: { id: draftId } });
  if (!source)
    throw new NotFoundException(`Skill tree draft ${draftId} was not found.`);
  if (source.createdBy !== author)
    throw new ForbiddenException('This draft belongs to another author.');
  if (edits === undefined) return source;
  const parsed = editsSchema.safeParse(edits);
  if (!parsed.success)
    throw new BadRequestException(
      'Invalid outline. Use up to 30 lessons and 60 prerequisites.',
    );
  const ids = new Map(parsed.data.nodes.map((n) => [n.id, n]));
  const original = layoutDraft(source);
  if (
    ids.size !== original.nodes.length ||
    ids.size !== parsed.data.nodes.length ||
    original.nodes.some((n) => !ids.has(n.id))
  )
    throw new BadRequestException(
      'Edited lessons must belong to this outline.',
    );
  return { ...parsed.data, durationWeeks: source.durationWeeks };
}

export async function previewOutline(
  tx: Prisma.TransactionClient,
  treeId: string,
  author: string,
  draftId: string,
  edits?: unknown,
) {
  const draft = await readOutline(tx, author, draftId, edits);
  const schedule = layoutDraft(draft);
  const current = await tx.node.findMany({
    where: { treeId, archivedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      title: true,
      quizVersion: true,
      pendingVersion: true,
      assessmentQuestions: { select: { version: true, prompt: true } },
    },
  });
  const edges = await tx.edge.findMany({
    where: { treeId },
    select: { sourceNodeId: true, targetNodeId: true },
  });
  const labels = new Map(current.map((n) => [n.id, n.title]));
  const existingTitles = new Set(
    current.map((n) => n.title.trim().toLowerCase()),
  );
  const duplicateTitles = schedule.nodes
    .filter((n) => existingTitles.has(n.title.trim().toLowerCase()))
    .map((n) => n.title);
  return {
    impact: await graphImpact(tx, treeId),
    schedule,
    duplicateTitles,
    current: current.map((n) => ({
      title: n.title,
      questions: n.assessmentQuestions
        .filter(
          (q) => q.version === n.quizVersion || q.version === n.pendingVersion,
        )
        .map((q) => ({
          prompt: q.prompt,
          pending: q.version === n.pendingVersion,
        })),
    })),
    removedEdges: edges.map((e) => ({
      from: labels.get(e.sourceNodeId),
      to: labels.get(e.targetNodeId),
    })),
  };
}
