import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import type { AuthUser } from '../auth/auth.types';
import {
  canRead,
  asMetadata,
  graphAccess,
  learningStates,
  lockedNode,
  lockGraph,
  publishedFor,
} from '../tree/graph-state';
import { recommend } from './recommendation';
import { touchStudyImpact } from '../tree/snapshots';
import { selfCheck, recordVisit } from './tracking';
import { activity } from './activity';

type Note = { note: string; bookmarked: boolean; revision: number };
type Evidence = {
  nodeId: string;
  questionId: string;
  prompt: string;
  failures: number;
  passed: boolean;
  lastWrongAt: Date | null;
  lastAt: Date;
};
type Link = {
  treeId: string;
  courseId: string | null;
  nodeId: string;
  title: string;
  treeTitle: string;
};
type Mistake = Link & {
  questionId: string;
  prompt: string;
  failures: number;
  resolved: boolean;
  lastWrongAt: Date;
  locked: boolean;
};

function student(user: AuthUser) {
  if (user.role !== 'student')
    throw new ForbiddenException('Only students have a learning workspace.');
  return user.userId;
}

@Injectable()
export class LearningService {
  constructor(private readonly prisma: PrismaService) {}
  check(
    user: AuthUser,
    nodeId: string,
    input?: Parameters<typeof selfCheck>[3],
  ) {
    return this.prisma.$transaction((tx) => selfCheck(tx, user, nodeId, input));
  }

  async study(user: AuthUser, nodeId: string, edit?: Note) {
    const userId = student(user);
    return this.prisma.$transaction(async (tx) => {
      const node = await lockedNode(tx, nodeId, userId);
      if (!canRead(user, node.tree)) throw new ForbiddenException();
      const visitedAt = edit
        ? undefined
        : await recordVisit(
            tx,
            userId,
            nodeId,
            node.tree.course?.timeZone ?? 'Asia/Shanghai',
          );
      const key = { userId, nodeId };
      const where = { userId_nodeId: key };
      const data = edit
        ? { note: edit.note.trim(), bookmarked: edit.bookmarked }
        : null;
      if (edit) {
        const existing = await tx.lessonStudy.findUnique({
          where,
          select: { revision: true },
        });
        if ((existing?.revision ?? 0) !== edit.revision)
          throw new ConflictException(
            'Your note changed in another tab. Copy your draft and refresh.',
          );
        await touchStudyImpact(tx, [nodeId]);
      }
      return tx.lessonStudy.upsert({
        where,
        create: {
          ...key,
          ...data,
          revision: edit ? 1 : 0,
          viewedAt: visitedAt,
          hasVisit: !edit,
        },
        update: edit
          ? { ...data, revision: { increment: 1 } }
          : { viewedAt: visitedAt, hasVisit: true },
        select: {
          note: true,
          bookmarked: true,
          revision: true,
          viewedAt: true,
        },
      });
    });
  }
  async goal(user: AuthUser, treeId: string, nodeId: string | null) {
    const userId = student(user);
    return this.prisma.$transaction(async (tx) => {
      await lockGraph(tx, treeId);
      const tree = await tx.tree.findUnique({
        where: { id: treeId },
        include: graphAccess(userId),
      });
      if (!tree) throw new NotFoundException('Tree not found.');
      if (!canRead(user, tree)) throw new ForbiddenException();
      const key = { treeId, userId };
      const previous = await tx.studyGoal.findUnique({
        where: { userId_treeId: key },
        select: { nodeId: true },
      });
      if ((previous?.nodeId ?? null) !== nodeId)
        await touchStudyImpact(tx, [
          ...(previous ? [previous.nodeId] : []),
          ...(nodeId ? [nodeId] : []),
        ]);
      if (!nodeId) {
        await tx.studyGoal.deleteMany({ where: key });
        return { nodeId: null };
      }
      const node = await tx.node.findFirst({
        where: { treeId, id: nodeId, archivedAt: null },
        select: { id: true },
      });
      if (!node)
        throw new BadRequestException(
          'Choose a current lesson from this tree.',
        );
      return tx.studyGoal.upsert({
        where: { userId_treeId: key },
        create: { ...key, nodeId },
        update: { nodeId },
        select: { nodeId: true },
      });
    });
  }

  async retired(user: AuthUser) {
    const userId = student(user);
    const rows = await this.prisma.node.findMany({
      where: {
        archivedAt: { not: null },
        tree: {
          OR: [
            { treeType: 'personal', ownerUserId: userId },
            {
              treeType: 'official',
              isPublic: true,
              course: { is: publishedFor(userId) },
            },
          ],
        },
        OR: [
          {
            studies: {
              some: {
                userId,
                OR: [{ note: { not: '' } }, { bookmarked: true }],
              },
            },
          },
          { goals: { some: { userId } } },
        ],
      },
      select: {
        id: true,
        treeId: true,
        title: true,
        archivedAt: true,
        tree: { select: { title: true, courseId: true } },
        goals: { where: { userId }, select: { nodeId: true } },
        studies: {
          where: { userId },
          select: { note: true, bookmarked: true },
        },
      },
      orderBy: [{ archivedAt: 'desc' }, { id: 'asc' }],
    });
    return rows.map((n) => ({
      nodeId: n.id,
      title: n.title,
      treeId: n.treeId,
      treeTitle: n.tree.title,
      courseId: n.tree.courseId,
      archivedAt: n.archivedAt,
      wasGoal: n.goals.length > 0,
      note: n.studies[0]?.note ?? '',
      bookmarked: n.studies[0]?.bookmarked ?? false,
    }));
  }

  async activity(user: AuthUser, treeId: string, days: number) {
    student(user);
    return this.prisma.$transaction((tx) => activity(tx, user, treeId, days), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }
  async overview(user: AuthUser) {
    const userId = student(user);
    return this.prisma.$transaction(
      async (tx) => {
        const trees = await tx.tree.findMany({
          where: {
            OR: [
              {
                treeType: 'official',
                isPublic: true,
                course: { is: publishedFor(userId) },
              },
              { treeType: 'personal', ownerUserId: userId },
            ],
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: {
            id: true,
            treeType: true,
            courseId: true,
            course: { select: { timeZone: true } },
            title: true,
            goals: { where: { userId }, select: { nodeId: true } },
            edges: { select: { sourceNodeId: true, targetNodeId: true } },
            nodes: {
              where: { archivedAt: null },
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                title: true,
                quizVersion: true,
                metadata: true,
                manualLocked: true,
                completions: {
                  where: { userId },
                  select: {
                    version: true,
                    completedAt: true,
                    reason: true,
                    carriedFrom: true,
                  },
                },
                studies: {
                  where: { userId },
                  select: {
                    viewedAt: true,
                    hasVisit: true,
                    note: true,
                    bookmarked: true,
                  },
                },
                assessmentQuestions: {
                  where: { status: 'approved' },
                  select: { version: true, id: true },
                },
              },
            },
          },
        });
        // One row per answered question. Ignore stale editions, detached nodes and
        // activity on trees that have since been withdrawn from this learner.
        const evidence = trees.length
          ? await tx.$queryRaw<Evidence[]>`
     SELECT a."nodeId", a."questionId", q.prompt,
            (COUNT(*) FILTER (WHERE NOT a."isCorrect"))::integer AS failures,
            BOOL_OR(a."isCorrect") AS passed,
            MAX(a."createdAt") FILTER (WHERE NOT a."isCorrect") AS "lastWrongAt",
            MAX(a."createdAt") AS "lastAt"
     FROM "AssessmentAttempt" a
     JOIN "Node" n ON n.id = a."nodeId" AND n."archivedAt" IS NULL
     JOIN "AssessmentQuestion" q ON q.id=a."questionId" AND q."nodeId"=n.id
        AND q.status='approved' AND q.version=n."quizVersion"
     WHERE a."userId"=${userId} AND n."treeId" IN (${Prisma.join(trees.map((tree) => tree.id))})
     GROUP BY a."nodeId",a."questionId",q.prompt
   `
          : [];
        const byNode = new Map<string, Evidence[]>();
        for (const row of evidence) {
          const entries = byNode.get(row.nodeId) ?? [];
          entries.push(row);
          byNode.set(row.nodeId, entries);
        }
        const mistakes: Mistake[] = [];
        const saved: (Link & {
          note: string;
          bookmarked: boolean;
          viewedAt: Date;
        })[] = [];
        const activities: (Link & { at: Date; completed: boolean })[] = [];
        const summaries = trees.map((tree) => {
          const order = (n: { metadata: Prisma.JsonValue }) =>
            Number(
              asMetadata(n.metadata).lessonOrder ?? Number.MAX_SAFE_INTEGER,
            );
          tree.nodes.sort((a, b) => order(a) - order(b));
          const states = learningStates(tree.nodes, tree.edges);
          let completed = 0,
            unresolved = 0,
            last = 0;
          const recency = new Map<string, number>();
          for (const n of tree.nodes) {
            const state = states.get(n.id)!;
            if (state.completedAt) completed++;
            const item = {
              treeId: tree.id,
              courseId: tree.courseId,
              nodeId: n.id,
              title: n.title,
              treeTitle: tree.title,
            };
            const study = n.studies[0];
            if (study?.note || study?.bookmarked)
              saved.push({ ...item, ...study });
            const completion = n.completions.find(
              (c) => c.version === n.quizVersion,
            );
            const earnedAt =
              completion?.reason === 'carry'
                ? completion.carriedFrom
                : state.completedAt;
            let time = Math.max(
              study?.hasVisit ? study.viewedAt.getTime() : 0,
              earnedAt?.getTime() ?? 0,
            );
            for (const q of byNode.get(n.id) ?? []) {
              time = Math.max(time, q.lastAt.getTime());
              if (!q.lastWrongAt) continue;
              const resolved = q.passed || !!state.completedAt;
              if (!resolved) unresolved++;
              mistakes.push({
                ...item,
                questionId: q.questionId,
                prompt: q.prompt,
                failures: q.failures,
                resolved,
                lastWrongAt: q.lastWrongAt,
                locked: state.status === 'locked',
              });
            }
            if (time) {
              last = Math.max(last, time);
              recency.set(n.id, time);
              activities.push({
                ...item,
                at: new Date(time),
                completed: !!state.completedAt,
              });
            }
          }
          const { goal, next, ready } = recommend(
            tree.nodes,
            tree.edges,
            states,
            tree.goals[0]?.nodeId,
            recency,
          );
          return {
            treeId: tree.id,
            courseId: tree.courseId,
            treeType: tree.treeType,
            title: tree.title,
            timeZone: tree.course?.timeZone ?? 'Asia/Shanghai',
            lessons: tree.nodes.map((n) => {
              const { status, unmet } = states.get(n.id)!;
              const week = asMetadata(n.metadata).week;
              return {
                id: n.id,
                title: n.title,
                week: typeof week === 'number' ? week : null,
                status,
                unmet,
                paused: n.manualLocked,
                source:
                  n.completions.find((c) => c.version === n.quizVersion)
                    ?.reason ?? null,
              };
            }),
            total: tree.nodes.length,
            completed,
            ready,
            unresolved,
            next,
            goal,
            lastAt: last ? new Date(last) : null,
          };
        });
        const personal = new Set(
          trees.filter((t) => t.treeType === 'personal').map((t) => t.id),
        );
        const slots = [4, 4];
        return {
          generatedAt: new Date(),
          trees: summaries.sort(
            (a, b) => (b.lastAt?.getTime() ?? 0) - (a.lastAt?.getTime() ?? 0),
          ),
          recent: activities
            .sort((a, b) => b.at.getTime() - a.at.getTime())
            .filter((item) => {
              const scope = Number(personal.has(item.treeId));
              if (!slots[scope]) return false;
              slots[scope] -= 1;
              return true;
            }),
          mistakes: mistakes.sort(
            (a, b) => b.lastWrongAt.getTime() - a.lastWrongAt.getTime(),
          ),
          saved: saved.sort(
            (a, b) => b.viewedAt.getTime() - a.viewedAt.getTime(),
          ),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
