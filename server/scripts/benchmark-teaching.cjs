// A real local HTTP report (authorization, SQL, JSON transfer and parsing).
// Fixture writes are confined to an empty, disposable schema.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { localHttp } = require('./test-schema.cjs');

async function benchmark({ db, api, queries }) {
  const { accessToken: token } = await api('/auth/register', undefined, {
    email: 'teacher@example.test',
    password: randomUUID(),
    role: 'teacher',
    displayName: 'Benchmark teacher',
  });
  const { courseId } = await api(
    '/course-kits/python-orders/import',
    token,
    {},
  );
  const path = '/courses/' + courseId;
  const design = await api(path + '/design', token);
  const { snapshot } = await api(path + '/design/publish', token, {
    draftId: design.draftId,
    expectedRevision: design.revision,
    baseRevision: design.liveRevision,
    impactToken: design.impact.impactToken,
  });
  const groups = await db.courseGroup.createManyAndReturn({
    data: Array.from({ length: 5 }, (_, i) => ({
      courseId,
      name: 'Group ' + i,
    })),
  });
  const { officialTreeId } = await api(path, token);
  const nodes = await db.node.findMany({
    where: { treeId: officialTreeId },
    include: { assessmentQuestions: true },
  });
  assert.equal(nodes.length, 12);
  assert(nodes.every((n) => n.assessmentQuestions.length === 2));
  async function fill(from, to) {
    const users = Array.from({ length: to - from }, (_, i) => ({
      id: 'p' + (from + i),
      displayName: 'Student ' + (from + i),
      email: 'p' + (from + i) + '@example.test',
      role: 'student',
      passwordHash: 'unused',
    }));
    await db.user.createMany({ data: users });
    await db.courseStudentPermission.createMany({
      data: users.map((u, i) => ({
        studentUserId: u.id,
        courseId,
        groupId: groups[(from + i) % groups.length].id,
      })),
    });
    const attempts = [],
      done = [];
    const start = Date.now() - 3600000;
    users.forEach((u, i) => {
      nodes.forEach((n, j) => {
        // Everyone reaches the last lesson, half still need one correction.
        const unfinished = n.metadata.lessonOrder === 11 && i % 2 === 0;
        n.assessmentQuestions.forEach((q, k) => {
          const at = start + n.metadata.lessonOrder * 10000 + 1000 * k;
          const wrong = (i + j + k) % 4 === 0 || (unfinished && k === 1);
          const entry = { nodeId: n.id, userId: u.id, questionId: q.id };
          if (wrong)
            attempts.push({
              ...entry,
              isCorrect: false,
              selectedOptionIndex: (q.correctOptionIndex + 1) % 4,
              status: 'failed',
              createdAt: new Date(at),
            });
          if (!unfinished || k === 0)
            attempts.push({
              ...entry,
              isCorrect: true,
              selectedOptionIndex: q.correctOptionIndex,
              status: 'passed',
              createdAt: new Date(at + 250),
            });
        });
        if (!unfinished)
          done.push({
            userId: u.id,
            nodeId: n.id,
            version: n.quizVersion,
            reason: 'assessment',
            completedAt: new Date(
              start + n.metadata.lessonOrder * 10000 + 2000,
            ),
          });
      });
    });
    await db.assessmentAttempt.createMany({ data: attempts });
    await db.learningCompletion.createMany({ data: done });
  }

  const results = [];
  async function measure(size, scope, filters, lessonCount) {
    const times = [],
      counts = [];
    const warmups = 5,
      samples = 35;
    for (let i = 0; i < warmups + samples; i++) {
      const before = queries(),
        start = performance.now();
      const result = await api(path + '/analytics' + filters, token);
      const elapsed = performance.now() - start;
      const q = queries() - before;
      assert.equal(result.summary.learners, size);
      assert.equal(result.summary.firstTotal, size * lessonCount * 2);
      assert.equal(result.nodes.length, lessonCount);
      assert.equal(result.questions.length, lessonCount * 2);
      if (lessonCount === 12) {
        assert.equal(result.summary.completed, size / 2);
        assert.equal(result.summary.unresolved, size / 2);
      }
      if (i >= warmups) {
        times.push(elapsed);
        counts.push(q);
      }
    }
    times.sort((a, b) => a - b);
    const ms = (p) => +times[Math.ceil(samples * p) - 1].toFixed(2);
    results.push({
      size,
      lessons: lessonCount,
      scope,
      samples,
      sqlMin: Math.min(...counts),
      sqlMax: Math.max(...counts),
      medianMs: ms(0.5),
      p95Ms: ms(0.95),
    });
  }
  await fill(0, 10);
  await measure(10, 'all', '', 12);
  await fill(10, 100);
  await measure(100, 'all', '', 12);
  await measure(100, 'week 1', '?week=1', 3);
  await measure(100, 'snapshot', '?snapshotId=' + snapshot.id, 12);
  console.table(results);
  assert(
    results.every((r) => r.sqlMin > 0),
    'Missing SQL query events',
  );
  assert.equal(
    results[0].sqlMax,
    results[1].sqlMax,
    'Report query count changed with cohort size',
  );
  assert.equal(
    results[2].sqlMax,
    results[1].sqlMax,
    'Report query count changed with lesson count',
  );
  assert(
    results.every((r) => r.p95Ms < 1000),
    'Local warm P95 exceeded the 1 second target',
  );
}

localHttp(benchmark).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
