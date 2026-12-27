import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, Tree } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import type { SkillTreeNodeStatus } from '../assessment/assessment.types';

export type GraphAccess = Pick<
  Tree,
  'id' | 'ownerUserId' | 'treeType' | 'isPublic'
> & {
  course?: {
    status: string;
    studio?: boolean;
    audience?: string;
    studentPermissions?: { canEditOfficialTree: boolean }[];
  } | null;
};

// The permissions relation is always filtered to the requesting learner.
export function publishedFor(userId: string): Prisma.CourseWhereInput {
  return {
    status: 'published',
    officialTree: { isPublic: true },
    OR: [
      { audience: 'open' },
      {
        audience: 'enrolled',
        studentPermissions: { some: { studentUserId: userId } },
      },
    ],
  };
}

export function canRead(user: AuthUser, tree: GraphAccess) {
  if (tree.ownerUserId === user.userId) return true;
  return (
    user.role === 'student' &&
    tree.treeType === 'official' &&
    tree.isPublic &&
    (!tree.course ||
      (tree.course.status === 'published' &&
        (tree.course.audience !== 'enrolled' ||
          Boolean(tree.course.studentPermissions?.length))))
  );
}

export function canEdit(user: AuthUser, tree: GraphAccess) {
  if (tree.ownerUserId === user.userId)
    return user.role === 'teacher'
      ? tree.treeType === 'official'
      : tree.treeType === 'personal';
  return (
    canRead(user, tree) &&
    Boolean(tree.course?.studentPermissions?.some((p) => p.canEditOfficialTree))
  );
}

export function assertOwner(user: AuthUser, tree: GraphAccess) {
  if (
    tree.ownerUserId !== user.userId ||
    user.role !== 'teacher' ||
    tree.treeType !== 'official'
  ) {
    throw new ForbiddenException(
      'Only the teacher who owns this course can manage assessments.',
    );
  }
}

export function graphAccess(userId: string) {
  return {
    course: {
      select: {
        status: true,
        studio: true,
        timeZone: true,
        trackingSince: true,
        audience: true,
        studentPermissions: {
          where: { studentUserId: userId },
          select: { canEditOfficialTree: true },
        },
      },
    },
  } as const;
}

export function asMetadata(value: Prisma.JsonValue | null): Prisma.JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value;
}

export function checkRevision(expected: number | undefined, actual: number) {
  if (expected !== undefined && expected !== actual)
    throw new ConflictException(
      'This item changed. Review the latest version before saving.',
    );
}

export async function lockGraph(tx: Prisma.TransactionClient, treeId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${treeId}, 0))`;
}

export function requireDirectEditing(tree: GraphAccess) {
  if (tree.treeType === 'official' && tree.course?.studio)
    throw new ConflictException(
      '请在课程设计中保存并发布。 · Use Course design to edit and publish this lesson.',
    );
}

export async function bumpGraph(
  tx: Prisma.TransactionClient,
  treeId: string,
  content = true,
) {
  return tx.tree.update({
    where: { id: treeId },
    data: {
      revision: { increment: 1 },
      ...(content ? { contentRevision: { increment: 1 } } : {}),
    },
    select: { revision: true },
  });
}

// Resolve stable identity first, then read the current node again under the same
// tree lock used by graph editing, publication, archiving and restoration.
export async function lockedNode(
  tx: Prisma.TransactionClient,
  nodeId: string,
  userId: string,
) {
  const identity = await tx.node.findUnique({
    where: { id: nodeId },
    select: { treeId: true },
  });
  if (!identity) throw new NotFoundException('Node not found.');
  await lockGraph(tx, identity.treeId);
  const node = await tx.node.findUnique({
    where: { id: nodeId },
    include: { tree: { include: graphAccess(userId) } },
  });
  if (!node || node.archivedAt)
    throw new NotFoundException('Node is no longer in the current graph.');
  return node;
}

export function learnerInclude(userId: string) {
  return {
    nodes: {
      where: { archivedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: {
        completions: {
          where: { userId },
          select: { version: true, completedAt: true },
        },
        assessmentQuestions: {
          where: { status: 'approved' },
          select: { version: true, id: true },
        },
      },
    },
    edges: true,
  } satisfies Prisma.TreeInclude;
}

type ProgressNode = {
  id: string;
  quizVersion: number;
  manualLocked: boolean;
  completions: { version: number; completedAt: Date }[];
  assessmentQuestions: { id: string; version: number }[];
};
type Dependency = { sourceNodeId: string; targetNodeId: string };
export type LearningState = {
  status: SkillTreeNodeStatus;
  unmet: string[];
  completedAt: Date | null;
  questionCount: number;
};

// Mastery is evidence for one learner and one edition. Eligibility is derived
// from the live edges, so adding or deleting prerequisites cannot leave stale locks.
export function learningStates(nodes: ProgressNode[], edges: Dependency[]) {
  const result = new Map<string, LearningState>();
  for (const node of nodes) {
    const completedAt =
      node.completions.find((c) => c.version === node.quizVersion)
        ?.completedAt ?? null;
    result.set(node.id, {
      status: completedAt
        ? 'mastered'
        : node.manualLocked
          ? 'locked'
          : 'available',
      completedAt,
      unmet: [],
      questionCount: node.assessmentQuestions.filter(
        (q) => q.version === node.quizVersion,
      ).length,
    });
  }
  for (const edge of edges) {
    const to = result.get(edge.targetNodeId);
    if (to && result.get(edge.sourceNodeId)?.status !== 'mastered') {
      to.unmet.push(edge.sourceNodeId);
      if (!to.completedAt) to.status = 'locked';
    }
  }
  return result;
}

export async function eligibleGraph(
  tx: Prisma.TransactionClient,
  treeId: string,
  nodeId: string,
  userId: string,
) {
  const graph = await tx.tree.findUniqueOrThrow({
    where: { id: treeId },
    include: learnerInclude(userId),
  });
  const state = learningStates(graph.nodes, graph.edges);
  const current = state.get(nodeId);
  if (!current || current.status !== 'available')
    throw new BadRequestException(
      'Already completed or prerequisites are still outstanding.',
    );
  return { graph, state, current };
}

export async function completeNode(
  tx: Prisma.TransactionClient,
  userId: string,
  nodeId: string,
  version: number,
  reason: 'assessment' | 'self',
  before: Awaited<ReturnType<typeof eligibleGraph>>,
) {
  const record = await tx.learningCompletion.create({
    data: { userId, nodeId, version, reason },
  });
  const updated = before.graph.nodes.map((n) =>
    n.id === nodeId ? { ...n, completions: [...n.completions, record] } : n,
  );
  return [...learningStates(updated, before.graph.edges)]
    .filter(
      ([id, state]) =>
        state.status === 'available' &&
        before.state.get(id)?.status === 'locked',
    )
    .map(([id]) => id);
}
