const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');

module.exports = async function charts({ register, request, enter, capture }) {
  const [teacher, a, b] = await Promise.all([
    register('teacher'),
    register('student'),
    register('student'),
  ]);
  const button = (page, name) =>
    page.getByRole('button', { name, exact: typeof name === 'string' });
  async function fits(p, width, area) {
    await p.setViewportSize({ width, height: 860 });
    await p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const delta = await p.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    assert(delta <= 0, area + ' overflow at ' + width + ': ' + delta);
  }
  async function csv(p, name) {
    const [f] = await Promise.all([
      p.waitForEvent('download'),
      button(p, name).click(),
    ]);
    return fs
      .readFileSync(await f.path(), 'utf8')
      .trim()
      .split(/\r?\n/);
  }
  const { courseId } = await request(
    '/course-kits/python-orders/import',
    {},
    teacher,
  );
  const base = '/courses/' + courseId;
  const title = '四周订单分析 · ' + randomUUID().slice(0, 6);
  await request(
    base,
    { title, audience: 'enrolled', timeZone: 'Asia/Shanghai' },
    teacher,
    'PATCH',
  );
  const d = await request(base + '/design', undefined, teacher);
  const { snapshot } = await request(
    base + '/design/publish',
    {
      draftId: d.draftId,
      expectedRevision: d.revision,
      baseRevision: d.liveRevision,
      impactToken: d.impact.impactToken,
    },
    teacher,
  );
  const { officialTreeId } = await request(base, undefined, teacher);
  async function enroll(name, user) {
    const group = await request(base + '/groups', { name }, teacher);
    await request(
      base + '/students',
      { email: user.user.email, groupId: group.id },
      teacher,
    );
    return group.id;
  }
  const am = await enroll('上午班', a),
    pm = await enroll('下午班', b);
  const graph = await request('/trees/' + officialTreeId, undefined, b);
  const [lesson] = graph.nodes;
  const path = '/nodes/' + lesson.id + '/assessments';
  const q = await request(path, undefined, b);
  const answer = (user, index, option) =>
    request(
      path + '/answer',
      { questionId: q[index].id, selectedOptionIndex: option },
      user,
    );
  await answer(a, 0, 0);
  await answer(a, 0, 1);
  await answer(a, 1, 3);
  await answer(b, 0, 2);
  const s = await enter(b, { viewport: { width: 1280, height: 860 } });
  await button(s, '本课待重练 · 1').click();
  assert.equal(await s.getByLabel('按课程筛选').inputValue(), officialTreeId);
  await button(s, /错题本/).click();
  assert.equal(await s.getByLabel('按课程筛选').inputValue(), '');
  await button(s, '我的课程').click();
  const charts = s.locator('.study-plots');
  const choose = charts.getByLabel('图表课程');
  await choose.selectOption(officialTreeId);
  const key = button(charts, /第 1 周 · 已锁定/);
  await key.press('Enter');
  await charts.getByText('先完成').first().waitFor();
  await charts.locator('summary').press('Enter');
  assert.equal(await charts.locator('table tbody tr').count(), 4);
  for (const width of [320, 390, 768, 1280]) await fits(s, width, 'weekly');
  await charts.locator('summary').press('Enter');
  await button(charts, /第 1 周 · 可学习/).click();
  await capture(s, 'charts-weekly');
  await button(charts, /开始学习/).click();
  await s.locator('article.question').first().waitFor();
  await button(s, /返回课程/).click();
  await button(charts, '学习复盘').click();
  await charts.locator('.date-bar').last().waitFor();
  assert.equal(await choose.inputValue(), officialTreeId);
  assert.equal(await charts.locator('.date-bar').count(), 7);
  await charts
    .locator('.date-bar[aria-label*="1 次提交"]')
    .first()
    .press('Enter');
  await charts
    .locator('.attempt-entry')
    .getByText('C · 答错', { exact: true })
    .waitFor();
  const block = '**/activity?days=28';
  await s.route(block, (r) =>
    r.request().method() === 'GET' ? r.abort() : r.fallback(),
  );
  await button(charts, '近 28 天').click();
  await charts.getByRole('alert').waitFor();
  assert.equal(
    await charts.locator('.date-bar, .attempt-entry, .plot-table').count(),
    0,
  );
  await s.unroute(block);
  await button(charts, '重试').click();
  await charts.locator('.date-bar').last().waitFor();
  assert.equal(await charts.locator('.date-bar').count(), 28);
  await charts.locator('.plot-table summary').press('Enter');
  assert.equal(await charts.locator('table tbody tr').count(), 28);
  for (const width of [1280, 768, 390, 320]) await fits(s, width, 'daily');
  await charts.locator('.plot-table summary').press('Enter');
  await charts.locator('.daily-mistakes summary').click();
  await charts
    .locator('.date-bar[aria-label*="1 次提交"]')
    .first()
    .press('Enter');
  await capture(s, 'charts-calendar-phone');
  await button(charts, /去订正/).click();
  await button(s, /返回课程/).click();
  await charts.locator('.date-bar').last().waitFor();
  assert.equal(await charts.locator('.date-bar').count(), 28);
  await s.close();
  console.log(
    'PASS · weekly prerequisites, daily detail, failed refresh, keyboard, correction and return filters',
  );

  const t = await enter(teacher, { viewport: { width: 1280, height: 860 } });
  const card = (p) => p.locator('[data-course-id="' + courseId + '"]');
  await button(card(t), '教学管理').click();
  const desktop = t.locator('.matrix-scroll'),
    compact = t.locator('.matrix-cards');
  const group = t.getByLabel('班级范围'),
    week = t.getByLabel('教学周'),
    version = t.getByLabel('课程版本');
  const cell = (view, who, unit) =>
    button(view, new RegExp(who + ' · ' + unit));
  await cell(desktop, '上午班', '01').waitFor();
  assert.match(await cell(desktop, '上午班', '01').innerText(), /100%/);
  assert.match(await cell(desktop, '下午班', '01').innerText(), /0%/);
  assert.match(await cell(desktop, '下午班', '02').innerText(), /—/);
  await cell(desktop, '下午班', '02').press('Enter');
  const details = t.locator('#class-breakdown');
  await details.getByText(/尚缺先修/).waitFor();
  await t.locator('#class-breakdown:focus').waitFor();
  await week.selectOption('1');
  await desktop.locator('thead th').nth(3).waitFor();
  await desktop.locator('thead th').nth(4).waitFor({ state: 'detached' });
  assert.equal(await details.count(), 0);
  await cell(desktop, '下午班', '01').click();
  assert((await details.textContent()).includes(b.user.displayName));
  await capture(t, 'charts-matrix');
  await t.locator('.matrix-panel .plot-table summary').press('Enter');
  assert.equal(
    await t.locator('.matrix-panel .plot-table tbody tr').count(),
    9,
  );
  for (const width of [768, 390, 320]) {
    await fits(t, width, 'matrix');
    if (width <= 390) {
      assert.equal(await desktop.isVisible(), false);
      assert.equal(await compact.isVisible(), true);
    }
  }
  await cell(compact, '上午班', '01').click();
  await details.getByText(a.user.displayName).waitFor();
  await t.locator('.matrix-panel .plot-table summary').click();
  await capture(t, 'charts-matrix-phone');
  await fits(t, 1280, 'progress');
  await group.selectOption(am);
  await cell(desktop, '下午班', '01').waitFor({ state: 'detached' });
  const matrix = await csv(t, '导出矩阵 CSV');
  assert.equal(matrix.length, 4);
  assert(
    matrix
      .slice(1)
      .every(
        (row) =>
          row.includes('上午班') &&
          row.includes('"current","1","Asia/Shanghai"'),
      ),
  );
  assert(matrix[1].includes('"100%"'));
  const grades = await csv(t, '导出成绩 CSV');
  assert.equal(grades.length, 2);
  assert(grades[1].includes(a.user.displayName));
  await version.selectOption(snapshot.id);
  await desktop.locator('thead th').nth(12).waitFor();
  assert.equal(await week.inputValue(), '');
  const failing = '**/analytics?*';
  await t.route(failing, (r) =>
    r.request().method() === 'GET' ? r.abort() : r.fallback(),
  );
  await group.selectOption(pm);
  await button(t, '重新加载').waitFor();
  assert.equal(await t.locator('.matrix-panel, #class-breakdown').count(), 0);
  assert.equal(await button(t, /导出.*CSV/).count(), 0);
  await Promise.all([
    t.waitForEvent(
      'requestfailed',
      (r) => r.url().includes('/analytics?') && r.method() === 'GET',
    ),
    button(t, '重新加载').click(),
  ]);
  await button(t, '重新加载').waitFor();
  await t.unroute(failing);
  await button(t, '课程设置').click();
  await button(t, '学习进度').click();
  await cell(desktop, '下午班', '01').waitFor();
  assert.equal(await version.inputValue(), snapshot.id);
  assert.equal(await group.inputValue(), pm);
  await week.selectOption('1');
  await desktop.locator('thead th').nth(4).waitFor({ state: 'detached' });
  await button(t, '节点与错题').click();
  await t.locator('.miss-row').first().press('Enter');
  await t.locator('#distractors:focus').waitFor();
  await t.getByText(/历史版本只读/).waitFor();
  assert.equal(await button(t, '起草题目修订').count(), 0);
  const choices = await csv(t, '导出选项 CSV');
  assert.equal(choices.length, 7);
  assert(
    choices
      .slice(1)
      .every(
        (row) =>
          row.includes('下午班') && row.includes('"' + snapshot.id + '","1"'),
      ),
  );
  assert(choices.some((row) => row.includes('"0","0","1","0","B"')));
  await version.selectOption('');
  await t.locator('.miss-row').first().waitFor();
  await group.selectOption('');
  const miss = t.locator('.miss-row').first();
  await miss.getByText(/A · .*C · /).waitFor();
  await miss.press('Enter');
  const drill = t.locator('#distractors');
  await drill.getByText(/首答样本 2 .*尚未通过 1/).waitFor();
  assert.equal(await drill.locator('.choice-split').count(), 4);
  await drill.getByText(/小样本/).waitFor();
  await capture(t, 'charts-choices');
  for (const width of [320, 390, 768, 1280]) await fits(t, width, 'choices');
  await button(t, '起草题目修订').click();
  await t.locator('#quiz-0:focus').waitFor();
  const check = await request(base + '/design', undefined, teacher);
  assert(check.draftId);
  assert.equal(check.document.lessons[0].questions[0].prompt, q[0].prompt);
  await t.close();
  const en = await enter(teacher, {
    language: 'en',
    viewport: { width: 390, height: 830 },
  });
  await button(card(en), /Manage|Teaching/).click();
  await en.getByText('Mastery by class').waitFor();
  await fits(en, 320, 'English class');
  await button(en, 'Lessons & questions').click();
  await en.locator('.miss-row').first().press('Enter');
  await en.locator('#distractors:focus').waitFor();
  await fits(en, 390, 'English chart');
  await en.close();
  console.log(
    'PASS · class drilldown, gaps vs zero, scoped CSV ×3, history, ties, mobile cards and review focus',
  );
};
