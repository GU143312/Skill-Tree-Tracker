import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { asMetadata } from './graph-state';

const draftSchema = z.object({
  nodes: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().trim().min(1),
        description: z.string(),
      }),
    )
    .min(1)
    .max(1000),
  edges: z.array(z.object({ sourceId: z.string(), targetId: z.string() })),
  durationWeeks: z.number().int().min(1).max(52),
});

// Compute levels from ALL prerequisites. A shortcut edge must never schedule
// a module before the end of its longest prerequisite chain.
export function layoutDraft(
  value: unknown,
  existing: { metadata: Prisma.JsonValue }[] = [],
) {
  const parsed = draftSchema.safeParse(value);
  if (!parsed.success) throw new BadRequestException('Invalid graph draft.');
  const { nodes, edges, durationWeeks } = parsed.data;
  const order = new Map(nodes.map((n, i) => [n.id, i]));
  if (order.size !== nodes.length)
    throw new BadRequestException('Duplicate node in draft.');
  const incoming = new Map(nodes.map((n) => [n.id, 0]));
  const children = new Map(nodes.map((n) => [n.id, new Set<string>()]));
  const level = new Map(nodes.map((n) => [n.id, 0]));
  for (const { sourceId, targetId } of edges) {
    if (
      !order.has(sourceId) ||
      !order.has(targetId) ||
      children.get(sourceId)!.has(targetId)
    )
      throw new BadRequestException('Invalid or duplicate draft edge.');
    children.get(sourceId)!.add(targetId);
    incoming.set(targetId, incoming.get(targetId)! + 1);
  }
  const queue = nodes.filter((n) => !incoming.get(n.id)).map((n) => n.id);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const target of children.get(id)!) {
      level.set(target, Math.max(level.get(target)!, level.get(id)! + 1));
      incoming.set(target, incoming.get(target)! - 1);
      if (incoming.get(target) === 0) queue.push(target);
    }
  }
  if (queue.length !== nodes.length)
    throw new BadRequestException('A draft cannot contain a cycle.');
  const counts = new Map<number, number>();
  for (const d of level.values()) counts.set(d, (counts.get(d) ?? 0) + 1);
  const height = Math.max(...counts.values());
  const row = new Map<number, number>();
  const startY = existing.reduce((y, n, i) => {
    const position = asMetadata(asMetadata(n.metadata).position ?? null);
    return Math.max(
      y,
      (typeof position.y === 'number'
        ? position.y
        : 100 + Math.floor(i / 3) * 230) + 250,
    );
  }, 100);
  const positioned = [...nodes]
    .sort(
      (a, b) =>
        level.get(a.id)! - level.get(b.id)! ||
        order.get(a.id)! - order.get(b.id)!,
    )
    .map((n, i) => {
      const col = level.get(n.id)!;
      const lane = row.get(col) ?? 0;
      row.set(col, lane + 1);
      const week =
        1 +
        Math.round((i / Math.max(1, nodes.length - 1)) * (durationWeeks - 1));
      return {
        ...n,
        week,
        position: {
          x: 120 + col * 360,
          y: startY + ((height - counts.get(col)!) / 2 + lane) * 230,
        },
      };
    });
  return { nodes: positioned, edges };
}
