const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { button, workshop } = require('./workshop.cjs');
module.exports = async function corrections(h) {
  const w = await workshop(h);
  const students = [
    w.student,
    ...(await Promise.all(
      Array.from({ length: 7 }, () => h.register('student')),
    )),
  ];
  for (const person of students.slice(1)) await w.enroll(person);
  const groups = await Promise.all(
    ['A', 'B'].map((name) => w.teach(w.path + '/groups', { name })),
  );
  const url = (i) => w.path + '/students/' + students[i].user.userId;
  const assign = (i, group) =>
    w.teach(url(i) + '/group', { groupId: groups[group].id }, 'PATCH');
  for (let i = 0; i < 2; i++) {
    await assign(i, 0);
    await w.teach(url(i) + '/name', { name: '小林', expected: null }, 'PATCH');
  }
  const route = '/nodes/' + w.nodes[0].id + '/assessments';
  const qs = await h.request(route, undefined, w.student);
  const lesson = w.initial.document.lessons[0];
  const answer = (i, good, j = 0) =>
    h.request(
      route + '/answer',
      {
        questionId: qs[j].id,
        selectedOptionIndex:
          (lesson.questions[j].correctOptionIndex + (good ? 0 : 1)) % 4,
      },
      students[i],
    );
  for (let i = 0; i < 2; i++) {
    await answer(i, false);
    await answer(i, true, 1);
  }
  const t = await h.enter(w.teacher, {
    viewport: { width: 1280, height: 900 },
  });
  await button(w.card(t), '教学管理').click();
  const download = async (name) => {
    const [f] = await Promise.all([
      t.waitForEvent('download'),
      button(t, name).click(),
    ]);
    return readFile(await f.path(), 'utf8');
  };
  const filter = async (label, value) => {
    const select = t.getByLabel(label, { exact: true });
    const [res] = await Promise.all([
      t.waitForResponse(
        (r) =>
          r.url().includes(w.path + '/analytics') &&
          r.request().method() === 'GET',
      ),
      select.selectOption(value),
    ]);
    assert.ok(res.ok());
    await button(t, /结课留档/).waitFor();
  };
  const snapshot = w.first.snapshot.id;
  await filter('课程版本', snapshot);
  const frozen = await download(/结课留档/);
  assert.ok(
    !frozen.includes(students[0].user.email) && !frozen.includes('小林'),
  );
  assert.ok(frozen.includes(snapshot));
  const archived = () =>
    t.evaluate(
      (html) =>
        [
          ...new DOMParser()
            .parseFromString(html, 'text/html')
            .querySelectorAll('#groups tbody tr'),
        ]
          .slice(0, 2)
          .map((tr) => Number(tr.cells[2].textContent)),
      frozen,
    );
  assert.deepEqual(await archived(), [4, 0]);
  await assign(0, 1);
  const snapshotTotal = (g) =>
    w
      .teach(w.path + '/analytics?snapshotId=' + snapshot + '&groupId=' + g.id)
      .then((r) => r.summary.attempts);
  assert.deepEqual(await Promise.all(groups.map(snapshotTotal)), [2, 2]);
  assert.deepEqual(await archived(), [4, 0]);
  console.log(
    'R03 · saved HTML preserves 4/0, current roster on the same snapshot reports 2/2',
  );
  for (let i = 2; i < 7; i++) {
    await assign(i, 0);
    if (i < 4) await answer(i, false);
    await answer(i, true);
  }
  await assign(0, 0);
  await assign(7, 0);
  await filter('课程版本', '');
  await filter('班级范围', groups[0].id);
  const week = String(lesson.week ?? 'unscheduled');
  await filter('教学周', week);
  const grades = await download('导出成绩 CSV');
  assert.ok(!grades.includes('@example.test'));
  const names = grades.split(/\r?\n/).filter((x) => x.startsWith('"小林"'));
  assert.equal(names.length, 2);
  assert.equal(
    new Set(names.map((line) => line.match(/ST-[A-F0-9]+/)[0])).size,
    2,
  );
  await button(t, '节点与错题').click();
  await t.locator('.miss-row').first().press('Enter');
  const panel = t.locator('#distractors .correction-block');
  const verify = async (done, left) => {
    await panel
      .locator('.correction-stats button')
      .last()
      .getByText(String(left), { exact: true })
      .waitFor();
    assert.deepEqual(await panel.locator('strong').allTextContents(), [
      '4',
      String(done),
      String(left),
    ]);
    const row = t.locator('.question-chart table tbody tr').first();
    assert.deepEqual((await row.locator('td').allTextContents()).slice(5, 9), [
      '4',
      String(done),
      String(left),
      25 * done + '%',
    ]);
    const choices = await download('导出选项 CSV');
    assert.ok(
      choices.includes(
        '","' +
          done +
          '","' +
          left +
          '","' +
          25 * done +
          '%","current","' +
          groups[0].id +
          '"',
      ),
    );
    const list = panel.locator('li');
    for (const [i, count] of [
      [0, 4],
      [1, done],
      [2, left],
    ]) {
      await panel.locator('.correction-stats button').nth(i).press('Enter');
      assert.equal(await list.count(), count);
    }
  };
  await verify(2, 2);
  await h.capture(t, 'correction-review');
  await h.capture(t.locator('#distractors'), 'correction-detail');
  await button(t, '起草题目修订').click();
  const target = t.locator('#quiz-0');
  await t.locator('#quiz-0:focus').waitFor();
  await target.getByLabel('答错提示（选填）').fill('核对两张表中关联的列。');
  await target.getByLabel('已审核第 1 题').check();
  await button(t, '检查并发布').click();
  await t.locator('.release-review').waitFor();
  await h.capture(t.locator('.release-review'), 'release-feedback');
  const warnings = t.locator('.release-review').getByRole('checkbox');
  if (await warnings.count()) await warnings.check();
  await button(t, '确认发布').click();
  await panel.waitFor();
  assert.equal(
    await t.getByLabel('班级范围', { exact: true }).inputValue(),
    groups[0].id,
  );
  assert.equal(
    await t.getByLabel('教学周', { exact: true }).inputValue(),
    week,
  );
  await verify(2, 2);
  await button(t, '起草题目修订').click();
  await t.locator('#quiz-0:focus').waitFor();
  await answer(0, true);
  await button(t, /← 返回/).click();
  await verify(3, 1);
  await t.close();
  console.log(
    'PASS · 8 learners, two identical names, graded correction 4/2/2 → 4/3/1 in drilldown, table and CSV after revision and return.',
  );
};
