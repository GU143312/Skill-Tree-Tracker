import { NotFoundException } from '@nestjs/common';
import { learnerCode } from '../courses/learner-code';
import type { Scope, Tx } from './access';
import { sameTask, submitted, type QueueInput } from './brief';

async function roster(tx: Tx, courseId: string, ids: string[]) {
  const members = await tx.courseStudentPermission.findMany({
    where: { courseId, studentUserId: { in: ids } },
    select: {
      studentUserId: true,
      rosterName: true,
      groupId: true,
      group: { select: { name: true } },
    },
  });
  const byUser = new Map(members.map((m) => [m.studentUserId, m]));
  return (id: string, name: string) => {
    const m = byUser.get(id);
    return {
      code: learnerCode(courseId, id),
      displayName: m?.rosterName ?? name,
      groupId: m?.groupId ?? null,
      groupName: m?.group?.name ?? null,
      enrolled: !!m,
    };
  };
}

// Select only immutable submission metadata for the queue. Apply status
// filters after picking the latest version so a returned v1 cannot reappear
// under "revise" while v2 is waiting for feedback.
export async function inbox(
  tx: Tx,
  { task, treeId, courseId }: Scope,
  query: QueueInput,
) {
  const groups = await tx.courseGroup.findMany({
    where: { courseId },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  if (
    query.groupId &&
    query.groupId !== 'ungrouped' &&
    !groups.some((g) => g.id === query.groupId)
  )
    throw new NotFoundException('Class not found in this course.');
  // Select by version, independent of clock adjustments. Do not load previous
  // responses or review text into memory just to build a class list.
  const latest = await tx.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT ON (s."studentId",s."nodeId",s."taskKey") s.id
    FROM "ProjectSubmission" s JOIN "Node" n ON s."nodeId"=n.id
    WHERE n."treeId"=${treeId}
    ORDER BY s."studentId",s."nodeId",s."taskKey",s.version DESC
  `;
  const records = await tx.projectSubmission.findMany({
    where: { id: { in: latest.map((r) => r.id) } },
    select: {
      id: true,
      nodeId: true,
      taskKey: true,
      studentId: true,
      version: true,
      submittedAt: true,
      student: { select: { displayName: true } },
      review: { select: { outcome: true, reviewedAt: true, scores: true } },
    },
    orderBy: [{ submittedAt: 'desc' }, { version: 'desc' }, { id: 'asc' }],
  });
  const people = await roster(tx, courseId, [
    ...new Set(records.map((r) => r.studentId)),
  ]);
  const items = records.flatMap((r) => {
    const person = people(r.studentId, r.student.displayName);
    const current = sameTask(task, r);
    const status = r.review?.outcome ?? 'pending';
    if (
      (query.groupId && (person.groupId ?? 'ungrouped') !== query.groupId) ||
      (query.status && status !== query.status) ||
      (query.edition && current !== (query.edition === 'current'))
    )
      return [];
    return [
      {
        id: r.id,
        taskKey: r.taskKey,
        version: r.version,
        submittedAt: r.submittedAt,
        current,
        person,
        status,
        reviewedAt: r.review?.reviewedAt ?? null,
        total: r.review?.scores.reduce((a, b) => a + b, 0) ?? null,
      },
    ];
  });
  return { groups, items, task };
}

export async function reviewHistory(
  tx: Tx,
  { treeId, courseId, task }: Scope,
  id: string,
) {
  const selected = await tx.projectSubmission.findFirst({
    where: { id, node: { treeId } },
    select: {
      nodeId: true,
      studentId: true,
      taskKey: true,
      student: { select: { displayName: true } },
    },
  });
  if (!selected) throw new NotFoundException();
  const { studentId, nodeId, taskKey } = selected;
  const person = (await roster(tx, courseId, [studentId]))(
    studentId,
    selected.student.displayName,
  );
  const versions = await tx.projectSubmission.findMany({
    where: { studentId, nodeId, taskKey },
    include: { review: true },
    orderBy: { version: 'desc' },
  });
  const canReview = !!(
    task?.enabled &&
    sameTask(task, selected) &&
    person.enrolled &&
    versions[0]?.id === id &&
    !versions[0]?.review
  );
  return { person, canReview, versions: versions.map(submitted) };
}
