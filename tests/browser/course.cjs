const assert = require('node:assert/strict');
const fs = require('node:fs');

module.exports = async function course({ register, request, enter, capture }) {
  const [teacher, student] = await Promise.all([
    register('teacher'),
    register('student'),
  ]);
  const t = await enter(teacher, { viewport: { width: 1280, height: 860 } });
  const button = (p, name) =>
    p.getByRole('button', { name, exact: typeof name === 'string' });
  const after = async (p, suffix, action) => {
    const [r] = await Promise.all([
      p.waitForResponse(
        (r) => r.url().endsWith(suffix) && r.request().method() !== 'OPTIONS',
      ),
      action(),
    ]);
    assert(r.ok(), suffix + ' ' + r.status());
    return r.json();
  };
  await button(t, '课程包').click();
  const kit = t.locator('.kit-grid article').filter({ hasText: 'Python' });
  await button(kit, /导入课程包/).waitFor();
  await capture(t, 'kit-library');
  const { courseId } = await after(t, '/python-orders/import', () =>
    button(kit, /导入课程包/).click(),
  );
  await button(t, '检查并发布').waitFor();
  const path = '/courses/' + courseId;
  const card = (p) => p.locator('[data-course-id="' + courseId + '"]');
  // Keep the one-lesson pilot independent of other course-kit prerequisites.
  const d = await request(path + '/design', undefined, teacher);
  const unit = d.document.lessons.find((l) => l.key === 'orders.group-region');
  if (d.document.lessons.length > 1) {
    await button(t, /返回/).first().click();
    await request(
      path + '/design',
      {
        draftId: d.draftId,
        expectedRevision: d.revision,
        baseRevision: d.liveRevision,
        document: {
          syllabus: { ...d.document.syllabus, requiredTopics: [] },
          lessons: [{ ...unit, requires: [] }],
        },
      },
      teacher,
      'PATCH',
    );
    await button(card(t), '课程设计').click();
  }
  await button(t, '检查并发布').click();
  await button(t, '确认发布').waitFor();
  await capture(t, 'pilot-review');
  await after(t, '/design/publish', () => button(t, '确认发布').click());
  const published = await request(path, undefined, teacher);
  const s = await enter(student, { viewport: { width: 390, height: 844 } });
  await s.getByPlaceholder('搜索课程').fill(published.title);
  await button(card(s), '查看官方树').click();
  await button(s, '节点列表').click();
  await button(s, /地区汇总/)
    .first()
    .click();
  await button(s, '展开面板').click();
  const m = s.locator('.lesson-material');
  await m.getByText('跟做示例').waitFor();
  const [file] = await Promise.all([
    s.waitForEvent('download'),
    button(m, /valid-orders.csv/).click(),
  ]);
  assert.equal(file.suggestedFilename(), 'valid-orders.csv');
  assert.equal(
    fs
      .readFileSync(await file.path(), 'utf8')
      .trim()
      .split(/\r?\n/).length,
    14,
  );
  await m.getByRole('checkbox').first().check();
  await button(m, '保存自检').click();
  await m.getByText('自检已保存').waitFor();
  await capture(s, 'pilot-material');
  const answer = async (q, index) => {
    const el = s.locator('article.question').filter({ hasText: q.prompt });
    await el.getByRole('radio').nth(index).check();
    return after(s, '/answer', () => button(el, '提交答案').click());
  };
  const [q, r] = unit.questions;
  assert.equal(await s.getByText(q.explanation).count(), 0);
  assert.equal((await answer(q, 1)).isCorrect, false);
  await s.getByText(q.hint, { exact: false }).first().waitFor();
  assert.equal(await s.getByText(q.explanation).count(), 0);
  assert.equal((await answer(q, 0)).isCorrect, true);
  assert.equal((await answer(r, 2)).nodeStatus, 'mastered');
  await s.getByText(/无需重复作答/).waitFor();
  await s.getByText('逐项解析', { exact: true }).first().click();
  await s.getByText(q.feedback[1], { exact: false }).first().waitFor();
  await button(s, /再练一次/).click();
  await s.locator('input[name="practice"]').first().check();
  await button(s, '检查练习答案').click();
  await s.getByText(/练习正确/).waitFor();
  assert(
    await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  const report = await request(path + '/analytics', undefined, teacher);
  assert.equal(report.summary.attempts, 3);
  assert.equal(report.summary.firstCorrect, 1);
  assert.equal(report.questions[0].commonMistake.option, q.options[1]);
  await after(s, '/learning/overview', () => button(s, /返回课程/).click());
  await button(card(s), '查看官方树').click();
  await button(s, '节点列表').click();
  await button(s, /地区汇总/)
    .first()
    .click();
  await s.locator('.self-check input:checked').waitFor();
  // Freeze fallback polling to prove the connected tab receives a post-commit
  // notification, even with no teacher present in the graph workspace.
  await s.getByText('已同步', { exact: true }).first().waitFor();
  const tree = '/trees/' + published.officialTreeId;
  const frozen = await request(tree + '/version', undefined, student);
  await s.route('**' + tree + '/version', (r) => r.fulfill({ json: frozen }));
  const live = await request(path + '/design', undefined, teacher);
  const stamp = (v) => ({
    draftId: v.draftId,
    expectedRevision: v.revision,
    baseRevision: v.liveRevision,
  });
  const next = live.document.lessons[0];
  next.title += ' · 全班核对';
  const saved = await request(
    path + '/design',
    {
      ...stamp(live),
      document: live.document,
    },
    teacher,
    'PATCH',
  );
  const before = await request(tree, undefined, student);
  assert.equal(before.nodes[0].title, unit.title);
  const updatedTitle = button(s, /地区汇总 · 全班核对/).first();
  assert.equal(await updatedTitle.isVisible(), false);
  await request(
    path + '/design/publish',
    {
      ...stamp(saved),
      acceptWarnings: true,
      impactToken: saved.impact.impactToken,
    },
    teacher,
  );
  await updatedTitle.waitFor({ timeout: 5000 });
  await s.locator('.self-check input:checked').waitFor();
  await s.getByText(/无需重复作答/).waitFor();
  console.log(
    'PASS · draft isolation and immediate publication to an open student tab without polling',
  );
  await s.close();
  await t.close();
  console.log(
    'PASS · local kit, publication, phone download and self-check, retry, practice, instructor evidence',
  );
};
