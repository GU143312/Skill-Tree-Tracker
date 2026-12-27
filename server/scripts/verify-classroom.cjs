// Verify both the published progress and the effect of a real correction.
// All users and attempts live in a fresh, disposable local schema.
const assert = require('node:assert/strict');
const { localHttp } = require('./test-schema.cjs');
localHttp(async ({ db, api }) => {
  const { seedBase } = require('../dist/prisma/seed');
  const { seedClassroom } = require('../dist/prisma/seed-classroom');
  await seedBase(db);
  assert(await db.$transaction(seedClassroom, { timeout: 30000 }));
  assert.equal(await db.$transaction(seedClassroom), false);
  const login = async (role) =>
    (
      await api('/auth/login', null, {
        email: role + '@example.com',
        password: role + '123',
      })
    ).accessToken;
  const teacher = await login('teacher'),
    student = await login('student');
  const analytics = '/courses/sample-python/analytics';
  const get = () => api(analytics, teacher);
  const before = await get();
  const statistics = (r) => [
    r.summary.learners,
    r.summary.started,
    r.summary.completed,
    r.summary.attempts,
    r.summary.firstCorrect,
    r.summary.firstTotal,
    r.summary.unresolved,
  ];
  assert.deepEqual(statistics(before), [8, 7, 2, 37, 22, 31, 3]);
  assert.deepEqual(
    before.nodes.map((n) => [
      n.firstCorrect,
      n.firstTotal,
      n.mastered,
      n.unresolved,
    ]),
    [
      [6, 7, 7, 0],
      [5, 7, 7, 0],
      [6, 6, 6, 0],
      [2, 6, 4, 2],
      [1, 3, 2, 1],
      [2, 2, 2, 0],
    ],
  );
  assert.deepEqual(before.weeks, [1, 2, 3, 4]);
  const group = before.nodes[3];
  const [q] = before.questions;
  assert.equal(q.nodeId, group.id);
  assert.equal(q.incorrect, 4);
  const week = await api(analytics + '?week=3', teacher);
  assert.deepEqual(
    week.nodes.map((n) => n.id),
    before.nodes.slice(3, 5).map((n) => n.id),
  );
  assert.equal(week.summary.courseCompleted, 2);
  const route = '/nodes/' + group.id + '/assessments';
  const request = {
    questionId: q.id,
    selectedOptionIndex: q.correctOptionIndex,
  };
  assert.equal(
    (await api(route + '/answer', student, request)).nodeStatus,
    'mastered',
  );
  const after = await get();
  assert.deepEqual(statistics(after), [8, 7, 2, 38, 22, 31, 2]);
  assert.equal(after.nodes[3].unresolved, 1);
  assert.deepEqual(after.questions[0].firstChoices, q.firstChoices);
  await api(route + '/practice', student, {
    ...request,
    selectedOptionIndex: (request.selectedOptionIndex + 1) % 4,
  });
  const practice = await get();
  assert.deepEqual(practice.summary, after.summary);
  assert.deepEqual(practice.questions, after.questions);
  const edition = await api(
    analytics + '?snapshotId=' + before.versions[0].id,
    teacher,
  );
  assert.deepEqual(edition.summary, after.summary);
  console.table(
    ['before', 'corrected', 'practice'].map((action, i) => {
      const [
        learners,
        started,
        completed,
        attempts,
        firstCorrect,
        firstTotal,
        unresolved,
      ] = statistics([before, after, practice][i]);
      return {
        action,
        learners,
        started,
        completed,
        attempts,
        firstCorrect,
        firstTotal,
        unresolved,
      };
    }),
  );
  console.log(
    'PASS · classroom totals, all six lessons, week and edition, correction and practice.',
  );
  await finishKit(api, teacher, student);
}).catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});

// Import a real project independently of the hand-counted class above.
async function finishKit(api, teacher, student) {
  const a = (path, body, method) => api(path, teacher, body, method),
    b = (path, body) => api(path, student, body);
  const qpath = (node) => '/nodes/' + node.id + '/assessments';
  const grade = (node, q, index) =>
    b(qpath(node) + '/answer', {
      questionId: q.id,
      selectedOptionIndex: index,
    });
  const install = () => a('/course-kits/python-orders/import', {});
  const first = await install(),
    c = first.courseId,
    p = '/courses/' + c;
  assert.equal((await install()).courseId, c);
  const get = () => a(p + '/design');
  const stamp = (d) => ({
    draftId: d.draftId,
    expectedRevision: d.revision,
    baseRevision: d.liveRevision,
  });
  const pub = (d) =>
    a(p + '/design/publish', {
      ...stamp(d),
      impactToken: d.impact.impactToken,
      acceptWarnings: true,
    });
  const d = await get();
  assert.equal(d.document.lessons.length, 12);
  d.document.lessons[0].description += ' · Local course';
  d.document.syllabus.memo = 'Private teacher revision';
  const edited = await a(
    p + '/design',
    { ...stamp(d), document: d.document },
    'PATCH',
  );
  await install();
  assert.deepEqual((await get()).document, edited.document);
  const firstEdition = await pub(edited);
  const info = await a(p);
  const tree = '/trees/' + info.officialTreeId;
  const live = await b(tree);
  assert.equal(live.nodes.length, 12);
  assert(!JSON.stringify(live).includes('Private teacher revision'));
  let tries = 0,
    correct = 0;
  for (const [i, n] of live.nodes.entries()) {
    const unit = edited.document.lessons[i];
    assert.equal(n.title, unit.title);
    const qs = await b(qpath(n));
    assert.equal(qs.length, 2);
    assert(!JSON.stringify(qs).includes('correctOptionIndex'));
    for (const [j, q] of qs.entries()) {
      const key = unit.questions[j].correctOptionIndex;
      if (i === 6 && j === 0) {
        const wrong = await grade(n, q, (key + 1) % 4);
        assert(!wrong.isCorrect && wrong.hint);
        tries++;
      }
      const result = await grade(n, q, key);
      assert(result.isCorrect);
      if (j === 1) assert.equal(result.nodeStatus, 'mastered');
      tries++;
      if (i !== 6 || j !== 0) correct++;
    }
  }
  const overview = await b('/learning/overview');
  const progress = overview.trees.find((n) => n.treeId === info.officialTreeId);
  assert.equal(progress.total, 12);
  assert.equal(progress.completed, 12);
  assert(!progress.next);
  const report = await a(p + '/analytics');
  assert.equal(report.summary.completed, 1);
  assert.equal(report.summary.firstTotal, 24);
  assert.equal(report.summary.attempts, tries);
  assert.equal(report.summary.firstCorrect, correct);
  assert.equal(report.summary.unresolved, 0);
  const before = await get();
  before.document.lessons[6].questions[0].prompt += ' (second edition)';
  before.document.lessons[6].mastery = 'keep';
  const next = await a(
    p + '/design',
    { ...stamp(before), document: before.document },
    'PATCH',
  );
  await pub(next);
  const current = await a(p + '/analytics');
  assert.equal(current.summary.completed, 1);
  assert.equal(current.nodes[6].carried, 1);
  const historical = await a(
    p + '/analytics?snapshotId=' + firstEdition.snapshot.id,
  );
  assert.deepEqual(historical.summary, report.summary);
  assert.equal(
    (await b('/learning' + tree + '/activity?days=7')).days.reduce(
      (s, d) => s + d.submissions,
      0,
    ),
    25,
  );
  console.log(
    'PASS full 12-lesson student journey: 24 quiz items, 25 graded tries, 23/24 first correct, 12/12 mastered, zero unresolved; old report matches after edition change.',
  );
}
