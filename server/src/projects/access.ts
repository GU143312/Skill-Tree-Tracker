import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { materialSchema } from '../design/document';
import { taskIdentity } from '../design/task';
import { asMetadata, lockGraph } from '../tree/graph-state';
import type { Task } from './brief';

export type Tx = Prisma.TransactionClient;
export type Scope = {
  courseId: string;
  treeId: string;
  task: Task | null;
  locked: boolean;
};

// Writes share the graph lock with publishing, restoration, roster changes and
// progression. Read permissions and the current task again after taking it.
export async function projectScope(
  tx: Tx,
  user: AuthUser,
  courseId: string,
  role: 'student' | 'teacher',
  write: boolean,
): Promise<Scope> {
  if (user.role !== role) throw new ForbiddenException();
  if (write) {
    const ref = await tx.course.findUnique({
      where: { id: courseId },
      select: { officialTreeId: true },
    });
    if (!ref) throw new NotFoundException();
    await lockGraph(tx, ref.officialTreeId);
  }
  const c = await tx.course.findUnique({
    where: { id: courseId },
    select: {
      sourceKey: true,
      status: true,
      ownerUserId: true,
      officialTreeId: true,
      officialTree: { select: { isPublic: true, treeType: true } },
      studentPermissions: {
        where: { studentUserId: user.userId },
        select: { id: true },
      },
    },
  });
  if (
    !c ||
    c.sourceKey !== 'python-orders' ||
    c.officialTree.treeType !== 'official'
  )
    throw new NotFoundException('No sales brief for this course.');
  const published = c.status === 'published' && c.officialTree.isPublic;
  if (
    role === 'teacher'
      ? c.ownerUserId !== user.userId
      : !published || !c.studentPermissions.length
  )
    throw new ForbiddenException(
      '仅在册学生与课程教师可使用。 · Course enrollment or ownership required.',
    );
  const treeId = c.officialTreeId;
  const node = await tx.node.findFirst({
    where: {
      treeId,
      archivedAt: null,
      metadata: { path: ['lesson', 'key'], equals: 'orders.deliver' },
    },
    select: {
      id: true,
      title: true,
      metadata: true,
      manualLocked: true,
      quizVersion: true,
    },
  });
  const m = node && materialSchema.safeParse(asMetadata(node.metadata).lesson);
  if (!node || !m?.success)
    return { courseId, treeId, task: null, locked: true };
  const { task, checks, rubric, project } = m.data;
  const spec = {
    title: node.title,
    task,
    checks,
    rubric: rubric.map((r) => ({
      ...r,
      inClass: /图|脚本|复现|重跑|chart|plot|script|reproduc/i.test(r.label),
    })),
  };
  const enabled =
    published &&
    project === 'sales-brief' &&
    !!task.trim() &&
    rubric.length > 0 &&
    rubric.every((r) => r.label.trim()) &&
    rubric.reduce((sum, r) => sum + r.points, 0) === 100;
  let locked = false;
  if (role === 'student' && enabled) {
    // A completed quiz still permits project work. Otherwise all direct
    // prerequisites must be mastered in their current scoring editions.
    const sources = await tx.edge.findMany({
      where: { treeId, targetNodeId: node.id },
      select: { sourceNode: { select: { id: true, quizVersion: true } } },
    });
    const done = await tx.learningCompletion.findMany({
      where: {
        userId: user.userId,
        nodeId: { in: [node.id, ...sources.map((e) => e.sourceNode.id)] },
      },
      select: { nodeId: true, version: true },
    });
    const mastered = (n: { id: string; quizVersion: number }) =>
      done.some((d) => d.nodeId === n.id && d.version === n.quizVersion);
    locked =
      !mastered(node) &&
      (node.manualLocked || sources.some((s) => !mastered(s.sourceNode)));
  }
  return {
    courseId,
    treeId,
    locked,
    task: {
      nodeId: node.id,
      taskKey: taskIdentity(m.data).taskKey,
      spec,
      enabled,
    },
  };
}
