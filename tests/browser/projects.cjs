const assert = require('node:assert/strict');
const { button, workshop } = require('./workshop.cjs');

module.exports = async function projects(h) {
  const w = await workshop(h, 'python-orders');
  const p = w.path + '/project';
  const peer = await h.register('student');
  await w.enroll(peer);
  const group = await w.teach(w.path + '/groups', { name: '统计实验班' });
  for (const who of [w.student, peer]) {
    const url = w.path + '/students/' + who.user.userId;
    await w.teach(url + '/group', { groupId: group.id }, 'PATCH');
    await w.teach(url + '/name', { name: '小林', expected: null }, 'PATCH');
  }
  const mine = (who = w.student) => h.request(p + '/mine', undefined, who);
  assert.equal((await mine()).task.enabled, false);
  const teacher = await h.enter(w.teacher, {
    viewport: { width: 1280, height: 900 },
  });
  await button(w.card(teacher), '课程设计').click();
  await teacher
    .locator('.plan-title')
    .filter({ hasText: '交付与复核' })
    .first()
    .click();
  const enabled = teacher.getByLabel('启用结课简报提交');
  await enabled.check();
  const touched = [];
  const previewCalls = (r) => {
    if (r.url().includes('/project/')) touched.push(r.method());
  };
  teacher.on('request', previewCalls);
  await button(teacher, '学生预览').click();
  await button(teacher, '已学完前置').click();
  await teacher
    .locator('.brief-fields')
    .getByLabel('统计口径')
    .fill('预览不保存');
  await button(teacher, 'English UI').click();
  await teacher.locator('.brief-fields').getByLabel('Valid rows').fill('13');
  await button(teacher, 'Exit preview').click();
  teacher.off('request', previewCalls);
  assert.deepEqual(touched, []);
  await button(teacher, '检查并发布').click();
  await teacher.getByText('开放简报提交', { exact: true }).waitFor();
  const warnings = teacher.locator('.release-review').getByRole('checkbox');
  if (await warnings.count()) await warnings.check();
  await button(teacher, '确认发布').click();
  await w.card(teacher).waitFor();
  await button(w.card(teacher), '教学管理').click();
  await button(teacher, '结课作品').click();
  const inbox = teacher.locator('.project-inbox');
  await inbox.getByText('此范围内还没有作品。').waitFor();
  await teacher.getByLabel('作品班级').selectOption(group.id);
  await teacher.getByLabel('复核状态').selectOption('pending');
  assert.ok((await mine()).locked);
  const idx = w.nodes.findIndex((n) => n.title.includes('12 ·'));
  assert.equal(idx, 11);
  for (const [i, node] of w.nodes.entries()) {
    const url = '/nodes/' + node.id + '/assessments';
    const qs = await h.request(url, undefined, w.student);
    for (const [j, q] of qs.entries()) {
      const result = await h.request(
        url + '/answer',
        {
          questionId: q.id,
          selectedOptionIndex:
            w.initial.document.lessons[i].questions[j].correctOptionIndex,
        },
        w.student,
      );
      assert.ok(result.isCorrect);
    }
  }
  const before = (await w.teach(w.path + '/analytics')).summary;
  assert.equal(before.attempts, 24);
  const s = await w.open(idx);
  const fits = async (page, n, selector = '.project-body') => {
    await page.setViewportSize({ width: n, height: 860 });
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    const [pageDelta, innerDelta] = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return [
        document.documentElement.scrollWidth - innerWidth,
        el.scrollWidth - el.clientWidth,
      ];
    }, selector);
    assert.ok(
      pageDelta <= 0 && innerDelta <= 1,
      selector + ' overflow at ' + n + ': ' + [pageDelta, innerDelta],
    );
  };
  const sizes = async (page, selector) => {
    for (const width of [320, 390, 768, 1280])
      await fits(page, width, selector);
  };
  const panel = s.getByRole('dialog');
  const open = () => button(s, '填写与查看反馈').press('Enter');
  const b = await h.enter(w.student, {
    language: 'en',
    viewport: { width: 390, height: 855 },
  });
  await b.getByPlaceholder('Search courses').fill(w.title);
  await button(w.card(b), 'View Official Tree').click();
  await button(b, 'My project').press('Enter');
  const separate = b.getByRole('dialog');
  await separate.getByLabel('Analysis scope').fill('A parallel private copy');
  await sizes(b);
  await open();
  await panel
    .getByLabel('统计口径')
    .fill('以清洗后的唯一订单为单位，统计有效的订单金额。');
  await panel.getByLabel('有效行数').fill('13');
  for (const [i, value] of ['490', '300', '290'].entries())
    await panel.getByLabel('金额 ' + (i + 1)).fill(value);
  await panel.getByLabel('异常处理').fill('只汇总地区名称完整的记录。');
  await panel
    .getByLabel('结论与局限')
    .fill('East 金额最高，三个地区共 1,080 元。');
  await button(panel, '保存私人草稿').click();
  await panel.getByText(/已保存私人草稿/).waitFor();
  assert.equal((await w.teach(p + '/queue')).items.length, 0);
  assert.equal((await mine(peer)).drafts.length, 0);
  await button(separate, 'Save private draft').click();
  await separate
    .locator('.brief-conflict')
    .getByText('A parallel private copy')
    .waitFor();
  await separate.getByText('Inspect latest private draft').click();
  await separate
    .locator('.brief-conflict')
    .getByText(/以清洗后的唯一订单/)
    .waitFor();
  b.once('dialog', (d) => d.accept());
  await button(separate, 'Discard local input').click();
  await separate.getByText('¥1,080.00', { exact: false }).first().waitFor();
  await b.close();
  await s.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  await button(s, '我的作品').click();
  await panel
    .getByText(/1,080.00/)
    .first()
    .waitFor();
  await sizes(s);
  await button(panel, /预览提交/).click();
  await panel
    .locator('.brief-view')
    .getByText('¥1,080.00', { exact: true })
    .waitFor();
  const endpoint = h.api + p + '/submissions';
  await s.route(endpoint, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const r = await route.fetch();
    assert.equal(r.status(), 201);
    await route.abort();
  });
  await button(panel, /确认提交 · v1/).click();
  await panel.getByRole('alert').waitFor();
  await s.unroute(endpoint);
  await button(panel, /确认提交 · v1/).click();
  await panel.locator('[data-receipt]').waitFor();
  assert.equal((await mine()).versions.length, 1);
  assert.equal((await mine(peer)).versions.length, 0);
  await button(teacher, '刷新作品').click();
  await inbox.locator('article').filter({ hasText: '小林' }).waitFor();
  const searchBy = teacher.getByPlaceholder('搜索姓名或代号');
  const code = (await w.teach(p + '/queue')).items[0].person.code;
  await searchBy.fill('absent');
  await inbox.getByText('此范围内还没有作品。').waitFor();
  await searchBy.fill(code);
  await inbox.locator('article').filter({ hasText: '小林' }).waitFor();
  await searchBy.clear();
  await sizes(teacher, '.project-inbox');
  const review = teacher.getByRole('dialog');
  const grades = async (values) => {
    for (const [i, v] of values.entries())
      await review.getByLabel('第 ' + (i + 1) + ' 项得分').fill(String(v));
  };
  await button(teacher, '复核作品').press('Enter');
  await review.getByText('¥1,080.00', { exact: true }).waitFor();
  await grades([25, 15, 18, 17]);
  assert.ok(await button(review, '退回修改').isDisabled());
  assert.ok(await button(review, '确认通过').isDisabled());
  await review
    .getByLabel('评语与修改建议')
    .fill('少了 70 元。请保留缺失地区的订单并说明分组规则。');
  await button(review, '退回修改').click();
  await review.waitFor({ state: 'hidden' });
  await inbox.getByText('此范围内还没有作品。').waitFor();
  await teacher.getByLabel('复核状态').selectOption('revise');
  await button(teacher, '查看作品').waitFor();
  await button(panel, '刷新反馈').click();
  await panel
    .locator('.brief-feedback')
    .first()
    .getByText(/少了 70/)
    .waitFor();
  await button(panel, /添加地区/).click();
  await panel.getByLabel('地区 4', { exact: true }).fill('Unknown');
  await panel.getByLabel('金额 4').fill('70');
  await panel
    .getByLabel('异常处理')
    .fill('缺失地区订单归入 Unknown，保留 70 元，分组与明细合计一致。');
  await panel
    .getByLabel('结论与局限')
    .fill('四组合计 1,150 元。East 最高，缺失地区不能推断位置。');
  await button(panel, /预览提交/).click();
  await panel.getByText('¥1,150.00', { exact: true }).first().waitFor();
  await h.capture(s, 'project-preview');
  await button(panel, /确认提交 · v2/).press('Enter');
  await panel.getByText(/已提交 · v2/).waitFor();
  await teacher.getByLabel('复核状态').selectOption('pending');
  await button(teacher, '复核作品').click();
  await review.getByText('¥1,150.00', { exact: true }).waitFor();
  assert.equal(await review.locator('.brief-record').count(), 2);
  await review.getByText('¥1,080.00', { exact: true }).waitFor();
  await sizes(teacher);
  await h.capture(teacher, 'project-compare');
  const teacherEn = await h.enter(w.teacher, {
    language: 'en',
    locale: 'en-US',
    viewport: { width: 1280, height: 860 },
  });
  await button(w.card(teacherEn), /Manage|Teaching/).click();
  await button(teacherEn, 'Final projects').click();
  await button(teacherEn, 'Review project').click();
  await teacherEn
    .getByRole('dialog')
    .getByText('¥1,150.00', { exact: true })
    .waitFor();
  await h.capture(teacherEn, 'en-project-compare');
  await teacherEn.close();
  await grades([30, 30, 19, 18]);
  await review
    .getByLabel('评语与修改建议')
    .fill('明细和分组已核对。建议在下一份简报注明数据来源。');
  await review.getByRole('checkbox').check();
  await button(review, '确认通过').click();
  await review.waitFor({ state: 'hidden' });
  await teacher.getByLabel('复核状态').selectOption('approved');
  await inbox.locator('article').getByText('97 / 100').waitFor();
  await button(panel, '刷新反馈').click();
  await panel
    .locator('.brief-feedback')
    .first()
    .getByText('97 / 100')
    .waitFor();
  await h.capture(s, 'project-feedback');
  await button(panel, '关闭').click();
  const now = (await w.teach(w.path + '/analytics')).summary;
  assert.deepEqual(now, before);
  const history = await mine();
  assert.deepEqual(
    history.versions.map((v) => [v.totalCents, v.review.outcome]),
    [
      [115000, 'approved'],
      [108000, 'revise'],
    ],
  );
  assert.equal((await mine(peer)).versions.length, 0);
  await s.close();
  await teacher.close();
  const en = await h.enter(w.teacher, {
    language: 'en',
    viewport: { width: 390, height: 860 },
  });
  await button(w.card(en), /Manage|Teaching/).click();
  await button(en, 'Final projects').press('Enter');
  await button(en, 'View project').press('Enter');
  await en.getByText('Score breakdown').first().waitFor();
  await sizes(en);
  await h.capture(en, 'en-project-feedback');
  await en.keyboard.press('Escape');
  await en.close();
  const edit = await w.read();
  delete edit.document.lessons[11].project;
  await w.publish(await w.save(edit));
  const reopened = await w.open(idx);
  await button(reopened, '作品记录').press('Enter');
  await reopened
    .getByText(/提交已关闭/)
    .first()
    .waitFor();
  assert.equal(await reopened.locator('.brief-fields').count(), 0);
  await reopened.close();
  console.log(
    'PASS · opt-in, 12 lessons, private draft, lost receipt, 1,080 → Unknown +70 → 1,150, return, resubmit, approval, pause with history, 24 attempts unchanged, bilingual widths',
  );
};
