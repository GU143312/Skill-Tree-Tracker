import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { PrismaClient, type Prisma } from '@prisma/client';
import { hashPassword } from '../src/auth/auth.utils';
import { pgAdapter } from '../src/pg-adapter';
import { getKit } from '../src/design/kits';
import { readLive, release } from '../src/design/live';
import { lockGraph } from '../src/tree/graph-state';
import { projectScope } from '../src/projects/access';

const zh = process.argv.includes('--zh');
const label = (cn: string, en: string) => (zh ? cn : en);
const sourceKey = 'python-orders';
const courseId = 'sample-orders-brief';

// Separate and opt-in: a demonstration import must never replace an instructor's
// own kit, saved design, enrollment, marks or project submissions.
export async function seedProjects(tx: Prisma.TransactionClient) {
  await lockGraph(tx, 'sample:' + courseId);
  const teacher = await tx.user.findUnique({
    where: { email: 'teacher@example.com' },
  });
  const learner = await tx.user.findUnique({
    where: { email: 'student@example.com' },
  });
  const demo = await tx.course.findUnique({ where: { id: 'course-web-dev' } });
  if (
    !teacher ||
    !learner ||
    teacher.role !== 'teacher' ||
    learner.role !== 'student' ||
    demo?.ownerUserId !== teacher.id
  )
    throw new Error('Run db:seed in a dedicated local demo database first.');
  if (
    await tx.course.findFirst({
      where: { OR: [{ id: courseId }, { ownerUserId: teacher.id, sourceKey }] },
      select: { id: true },
    })
  )
    return false;
  const ownerUserId = teacher.id;
  const title = label('订单简报 · 作品试教', 'Order brief · project demo');
  const { info, document } = structuredClone(getKit(sourceKey));
  const last = document.lessons.find((v) => v.key === 'orders.deliver')!;
  last.project = 'sales-brief';
  for (const u of document.lessons)
    for (const q of u.questions) q.itemKey = randomUUID();
  const shell = await tx.tree.create({
    data: { title, ownerUserId, isPublic: false, treeType: 'official' },
  });
  await tx.course.create({
    data: {
      id: courseId,
      officialTreeId: shell.id,
      ownerUserId,
      title,
      sourceKey,
      sourceVersion: info.version,
      description: label(
        '模拟数据。查看两位同名学生的简报、退回建议和重交版本。',
        'Synthetic work. Compare two learners with the same name and review a revision.',
      ),
      studio: true,
      status: 'draft',
      audience: 'enrolled',
    },
  });
  const tree = await tx.tree.update({
    where: { id: shell.id },
    data: { courseId },
  });
  await release(
    tx,
    tree,
    courseId,
    ownerUserId,
    document,
    await readLive(tx, tree),
  );
  const group = await tx.courseGroup.create({
    data: { courseId, name: label('统计实验班', 'Statistics lab') },
  });
  const peer = await tx.user.create({
    data: {
      email: 'brief-' + randomUUID() + '@example.test',
      displayName: 'Sample ' + randomUUID().slice(0, 12),
      role: 'student',
      passwordHash: hashPassword(randomUUID()),
    },
  });
  const users = [learner.id, peer.id];
  await tx.courseStudentPermission.createMany({
    data: users.map((studentUserId) => ({
      courseId,
      studentUserId,
      groupId: group.id,
      rosterName: label('小林', 'Alex'),
    })),
  });
  const nodes = await tx.node.findMany({
    where: { treeId: tree.id },
    include: { assessmentQuestions: true },
  });
  const now = Date.now();
  const at = (mins: number) => new Date(now - mins * 60000);
  await tx.assessmentAttempt.createMany({
    data: users.flatMap((userId) =>
      nodes.flatMap((n) =>
        n.assessmentQuestions.map((q) => ({
          userId,
          nodeId: n.id,
          questionId: q.id,
          selectedOptionIndex: q.correctOptionIndex,
          status: 'passed',
          isCorrect: true,
          createdAt: at(95),
        })),
      ),
    ),
  });
  await tx.learningCompletion.createMany({
    data: users.flatMap((userId) =>
      nodes.map((n) => ({
        userId,
        nodeId: n.id,
        version: n.quizVersion,
        completedAt: at(94),
        reason: 'assessment',
      })),
    ),
  });
  const { task } = await projectScope(
    tx,
    {
      userId: ownerUserId,
      role: 'teacher',
      displayName: teacher.displayName,
      email: teacher.email,
    },
    courseId,
    'teacher',
    false,
  );
  if (!task?.enabled) throw Error('Check the project kit before seeding.');
  const { taskKey, nodeId, spec } = task;
  const v1 = {
    basis: label(
      '按清洗后的订单汇总，金额单位为元。',
      'Sum cleaned orders in CNY.',
    ),
    validRows: '13',
    regions: [
      { name: 'East', amount: '490' },
      { name: 'South', amount: '300' },
      { name: 'West', amount: '290' },
    ],
    explanation: label(
      '按已有地区名汇总。',
      'Only named regions were grouped.',
    ),
    conclusion: label(
      '三个地区共 1,080 元，East 最高。',
      'East leads. Named regions total CNY 1,080.',
    ),
  };
  const v2 = {
    ...v1,
    regions: [...v1.regions, { name: 'Unknown', amount: '70' }],
    explanation: label(
      '缺失地区保留在 Unknown 组。',
      'Keep orders with missing regions in Unknown.',
    ),
    conclusion: label(
      '四组合计与明细一致，共 1,150 元。不能推测未知订单的地区。',
      'All four groups match the ledger, CNY 1,150. We cannot infer the missing region.',
    ),
  };
  for (const studentId of users) {
    const target = { nodeId, studentId, taskKey, spec };
    const first = await tx.projectSubmission.create({
      data: {
        ...target,
        requestId: randomUUID(),
        draftRevision: 1,
        version: 1,
        content: v1,
        submittedAt: at(65),
      },
    });
    await tx.projectReview.create({
      data: {
        submissionId: first.id,
        requestId: randomUUID(),
        reviewerId: ownerUserId,
        outcome: 'revise',
        scores: [24, 14, 18, 16],
        reviewedAt: at(40),
        feedback: label(
          '明细比地区合计多 70 元。请查明地区为空的订单应该怎样分组，再按周核对。',
          'The ledger exceeds the grouped total by CNY 70. Account for missing regions and reconcile the weekly figures.',
        ),
      },
    });
    const revised = studentId === peer.id;
    await tx.projectDraft.create({
      data: {
        ...target,
        content: revised ? v2 : v1,
        revision: revised ? 2 : 1,
        updatedAt: at(revised ? 15 : 67),
      },
    });
    if (revised)
      await tx.projectSubmission.create({
        data: {
          ...target,
          requestId: randomUUID(),
          draftRevision: 2,
          version: 2,
          content: v2,
          submittedAt: at(10),
        },
      });
  }
  return true;
}

if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (
    !url ||
    process.env.NODE_ENV === 'production' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)
  )
    throw new Error('Use a dedicated local demo database for project samples.');
  const db = new PrismaClient({
    adapter: pgAdapter({ connectionString: url }),
  });
  db.$transaction(seedProjects, { timeout: 30000 })
    .then((ok) =>
      console.log(
        ok
          ? 'Local project sample created.'
          : 'Project sample or Python kit already exists. No changes.',
      ),
    )
    .catch((e: Error) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
