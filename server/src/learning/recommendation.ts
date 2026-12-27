import type { Prisma } from '@prisma/client';
import type { LearningState } from '../tree/graph-state';

export type StudyNode = { id: string; title: string };
type Link = { sourceNodeId: string; targetNodeId: string };

// Restrict suggestions to the selected goal and its prerequisite closure when
// possible. Recency breaks ties. An explicit teacher pause always takes priority.
export function recommend(
  nodes: StudyNode[],
  edges: Link[],
  states: Map<string, LearningState>,
  goalId: string | undefined,
  recent: Map<string, number>,
) {
  const goal = nodes.find((n) => n.id === goalId);
  const parents = new Map<string, string[]>();
  for (const edge of edges) {
    const values = parents.get(edge.targetNodeId) ?? [];
    values.push(edge.sourceNodeId);
    parents.set(edge.targetNodeId, values);
  }
  const path = new Set<string>();
  const stack = goal ? [goal.id] : [];
  while (stack.length) {
    const id = stack.pop()!;
    if (path.has(id) || !states.has(id)) continue;
    path.add(id);
    // A completed lesson satisfies the dependency even if the teacher
    // added new prerequisites later. Don't ask the learner to redo it.
    if (states.get(id)?.status === 'mastered') continue;
    stack.push(...(parents.get(id) ?? []));
  }
  const ready = nodes.filter((n) => states.get(n.id)?.status === 'available');
  const next = (pool: StudyNode[]) =>
    pool.reduce<StudyNode | undefined>((top, n) => {
      if (!top || (recent.get(n.id) ?? 0) > (recent.get(top.id) ?? 0)) return n;
      return top;
    }, undefined);
  const first = next(ready.filter((n) => path.has(n.id))) ?? next(ready);
  const summary = (n: StudyNode) => ({ id: n.id, title: n.title });
  return {
    next: first ? summary(first) : null,
    ready: ready.length,
    goal: goal
      ? {
          ...summary(goal),
          reached: states.get(goal.id)?.status === 'mastered',
          remaining: [...path].filter(
            (id) => states.get(id)?.status !== 'mastered',
          ).length,
        }
      : null,
    path: [...path],
  };
}

// Use the same activity signals as the dashboard. Never load a note or an
// answer into the graph. Completed lessons are excluded by recommend().
export async function recentLessons(
  tx: Prisma.TransactionClient,
  treeId: string,
  userId: string,
) {
  const activity = await tx.$queryRaw<{ nodeId: string; lastAt: Date }[]>`
   SELECT "nodeId", MAX(at) AS "lastAt" FROM (
      SELECT s."nodeId",s."viewedAt" AS at
      FROM "LessonStudy" s JOIN "Node" n ON n.id=s."nodeId"
      WHERE s."userId"=${userId} AND s."hasVisit" AND n."treeId"=${treeId} AND n."archivedAt" IS NULL
      UNION ALL
      SELECT a."nodeId",a."createdAt" AS at
      FROM "AssessmentAttempt" a JOIN "Node" n ON n.id=a."nodeId"
      JOIN "AssessmentQuestion" q ON q.id=a."questionId" AND q."nodeId"=n.id
      WHERE a."userId"=${userId} AND n."treeId"=${treeId} AND n."archivedAt" IS NULL
      AND q.status='approved' AND q.version=n."quizVersion"
    ) AS events GROUP BY "nodeId"`;
  return new Map(activity.map((a) => [a.nodeId, a.lastAt.getTime()]));
}
