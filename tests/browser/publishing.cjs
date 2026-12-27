const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function publishing({
  request,
  register,
  enter,
  capture,
}) {
  const teacher = await register('teacher');
  const student = await register('student');
  const title = 'Publishing ' + randomUUID().slice(0, 6);
  const course = await request('/courses', { title }, teacher);
  const base = '/trees/' + course.officialTree.id;
  const t = await enter(teacher);
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  const card = (p) => p.locator('[data-course-id="' + course.id + '"]');
  const open = (p, isTeacher) =>
    button(card(p), isTeacher ? '进入官方树' : '查看官方树').click();
  const waitPost = (suffix) =>
    t.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith(suffix),
    );
  const view = () => request(base, undefined, student);
  await open(t, true);
  await t.getByRole('button', { name: /添加节点/ }).click();
  await t.getByPlaceholder('请输入节点标题').fill('Foundations');
  await t
    .getByPlaceholder('请输入节点描述')
    .fill('Choose the first option to practice.');
  await button(t, '创建节点').click();
  await t.getByLabel('老师手动编辑题目').check();
  for (const [i, prompt] of ['First exercise', 'Second exercise'].entries()) {
    if (i) await button(t, '再加一题').click();
    await t.getByLabel('手动题目题干').nth(i).fill(prompt);
    for (const value of 'ABCD')
      await t
        .getByLabel('选项 ' + value)
        .nth(i)
        .fill('Option ' + value);
  }
  await t.getByLabel('副标题').fill('Week 1');
  await button(t, '保存节点信息').click();
  await t.getByText('节点信息已保存。').waitFor();
  let unsaved = '';
  t.once('dialog', async (d) => {
    unsaved = d.message();
    await d.dismiss();
  });
  await button(t, /返回课程/).click();
  assert.match(unsaved, /未保存/);
  assert.equal(
    await t.getByLabel('手动题目题干').nth(1).inputValue(),
    'Second exercise',
  );
  const [reply] = await Promise.all([
    waitPost('/manual/batch'),
    button(t, '保存手动题目').click(),
  ]);
  assert.equal(reply.status(), 201);
  await t.getByText(/Second exercise/).waitFor();
  await button(t, /返回课程/).click();
  await card(t).locator('select').first().selectOption('published');
  await card(t)
    .locator('select')
    .first()
    .evaluate((e) => e.blur());
  await t.waitForFunction(
    (id) =>
      document.querySelector('[data-course-id="' + id + '"] select')?.value ===
      'published',
    course.id,
  );
  await open(t, true);
  const foundation = (await view()).nodes[0].id;
  await t.locator('.react-flow__node[data-id="' + foundation + '"]').click();
  const s = await enter(student);
  await open(s, false);
  const original = (await view()).nodes[0].id;
  const node = (p) =>
    p.locator('.react-flow__node[data-id="' + original + '"]');
  await node(s).click();
  const answer = async () => {
    const article = s
      .locator('article.question')
      .filter({ has: s.getByRole('button', { name: '提交答案' }) })
      .first();
    await article.getByRole('radio').first().check();
    const [r] = await Promise.all([
      s.waitForResponse((r) => r.url().endsWith('/answer')),
      button(article, '提交答案').click(),
    ]);
    assert.equal(r.status(), 201);
    await s.waitForFunction(
      () => !document.querySelector('.st-quiz button:disabled'),
    );
  };
  await answer();
  assert.equal((await view()).nodes[0].status, 'available');
  await answer();
  await s.getByText(/无需重复作答/).waitFor();
  await t.getByLabel('AI失败备用题数量').fill('2');
  await button(t, '生成新版草稿').click();
  await button(t, '审批通过').first().waitFor();
  assert.equal(await button(t, '审批通过').count(), 2);
  await button(t, '修改草稿').first().click();
  await t.getByLabel('手动题目题干').fill('Teacher revision');
  await t.getByLabel('答错提示（选填）').fill('Look at the first example.');
  await button(t, '保存草稿修改').click();
  await t.getByText(/Teacher revision/).waitFor();
  assert.equal(await s.getByText(/Teacher revision/).count(), 0);
  await button(t, '审批通过').first().click();
  await t.getByText(/已审核，等待其它题目/).waitFor();
  assert.equal((await view()).nodes[0].status, 'mastered');
  await capture(t, 'draft-review');
  await button(t, '审批通过').first().click();
  await button(s, '提交答案').first().waitFor({ timeout: 6500 });
  await s.getByText(/Teacher revision/).waitFor();
  assert.equal((await view()).nodes[0].status, 'available');
  console.log(
    'PASS course publication, two-question batch, draft isolation and full review before retake',
  );
  await button(t, '版本历史').click();
  await t.getByLabel('版本名称').fill('After review');
  await button(t, '保存版本').click();
  await t.getByText('After review', { exact: true }).waitFor();
  await button(t, '导入大纲').click();
  await button(t, '预览大纲').click();
  await button(t, '覆盖原树').waitFor();
  await t.locator('.outline-impact summary').click();
  await t
    .locator('.outline-impact')
    .getByText('Foundations', { exact: true })
    .waitFor();
  await button(t, '编辑节点和先修').click();
  await t.getByLabel('大纲节点标题').fill('Plan revised');
  await t.getByLabel('修改节点').selectOption({ index: 1 });
  await t.getByRole('checkbox', { name: 'Plan revised' }).uncheck();
  await button(t, '重新预览').click();
  await t
    .locator('.outline-week')
    .filter({ hasText: 'Plan revised' })
    .waitFor();
  await capture(t, 'outline-revised');
  const dialogs = [];
  t.on('dialog', async (d) => {
    dialogs.push(d.message());
    await d.accept();
  });
  const [changed] = await Promise.all([
    waitPost('/drafts/import'),
    button(t, '覆盖原树').click(),
  ]);
  assert.equal(changed.status(), 201);
  assert.match(dialogs[0], /2 次作答/);
  await node(t).waitFor({ state: 'detached' });
  const updated = await view();
  assert.equal(updated.nodes.length, 6);
  assert.equal(updated.edges.length, 4);
  assert.equal(
    updated.nodes.some(
      (n) => n.title === 'Plan revised' && n.metadata.subtitle === 'Week 1',
    ),
    true,
  );
  await button(t, '版本历史').click();
  await button(
    t.locator('article').filter({ hasText: 'After review' }),
    '恢复',
  ).click();
  await t
    .locator('#compare-restore')
    .getByText('Foundations', { exact: true })
    .waitFor();
  await button(t, '确认恢复').click();
  await node(t).waitFor();
  await node(s).waitFor();
  const restored = await view();
  assert.equal(restored.nodes.length, 1);
  assert.equal(restored.nodes[0].id, original);
  const questions = await request(
    '/nodes/' + restored.nodes[0].id + '/assessments/history',
    undefined,
    teacher,
  );
  assert.equal(
    questions.reduce((sum, q) => sum + q.attempts, 0),
    2,
  );
  console.log(
    'PASS impact confirmation, outline replacement, restoration and preserved history',
  );
  await s.close();
  await t.close();
};
