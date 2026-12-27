const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
module.exports = async function studio({ register, request, enter, capture }) {
  const teacher = await register('teacher');
  const p = await enter(teacher, { viewport: { width: 1280, height: 860 } });
  const btn = (p, name) =>
    p.getByRole('button', { name, exact: typeof name === 'string' });
  const press = (p, name) => btn(p, name).click();
  const after = async (p, suffix, action, method = 'POST') => {
    const [r] = await Promise.all([
      p.waitForResponse(
        (r) => r.url().endsWith(suffix) && r.request().method() === method,
      ),
      action(),
    ]);
    assert(r.ok(), suffix + ' ' + r.status());
    return r.json();
  };
  const fits = async (p) =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      'Unexpected horizontal overflow',
    );
  await press(p, '课程包');
  const { courseId } = await after(p, '/python-orders/import', () =>
    press(
      p.locator('.kit-grid article').filter({ hasText: 'Python' }),
      /导入课程包/,
    ),
  );
  const path = '/courses/' + courseId,
    card = (tab) => tab.locator('[data-course-id="' + courseId + '"]');
  const read = () => request(path + '/design', undefined, teacher);
  const open = (tab) => press(card(tab), '课程设计');
  const title = (tab) => tab.getByLabel('课节名称', { exact: true });
  const unit = (tab, label) =>
    tab.locator('.plan-title').filter({ hasText: label }).first();
  await title(p).waitFor();
  await fits(p);
  await capture(p, 'studio-desktop');
  assert.equal(await p.locator('.plan-row').count(), 12);
  await press(p, '技能树');
  await p.locator('.plan-graph').waitFor();
  await capture(p, 'studio-graph');
  await press(p, '课节列表');
  await unit(p, '选择图形').click();
  await p.getByLabel('教学周', { exact: true }).selectOption('2');
  await press(p, '预览修正');
  await press(p, /应用修正/);
  await press(p, /撤销/);
  assert.equal(await p.getByLabel('教学周', { exact: true }).inputValue(), '2');
  await press(p, /重做/);
  assert.equal(await p.getByLabel('教学周', { exact: true }).inputValue(), '3');
  await p.getByLabel('教学周', { exact: true }).selectOption('4');
  await press(p, '预览修正');
  await press(p, /应用修正/);
  await unit(p, '地区汇总').click();
  const before = await read();
  const calls = [];
  const log = (r) => {
    if (/\/(learning|assessments|students|roster)(?:\/|\?|$)/.test(r.url()))
      calls.push(r.method() + ' ' + new URL(r.url()).pathname);
  };
  p.on('request', log);
  await press(p, '学生预览');
  await p.getByText('已锁定', { exact: true }).waitFor();
  await press(p, '已学完前置');
  await p.getByText('可学习', { exact: true }).waitFor();
  await press(p, '模拟一次错误');
  await press(p, '手机宽度');
  await p
    .getByText(/找出地区为空的订单/)
    .first()
    .waitFor();
  await press(p, 'English UI');
  await p.getByText(/Try again/).waitFor();
  await capture(p, 'studio-preview');
  await press(p, 'Exit preview');
  p.off('request', log);
  assert.deepEqual(calls, []);
  assert.equal((await read()).impact.impactToken, before.impact.impactToken);
  assert.match(await title(p).inputValue(), /地区汇总/);
  await press(p, /测验 · 2/);
  const first = p.locator('#quiz-0');
  await first.getByLabel('选项 B', { exact: true }).fill('1,080');
  await first.getByText(/重复选项/).waitFor();
  await press(p, '检查并发布');
  await p
    .locator('.release-review .issue-link')
    .filter({ hasText: '互不重复' })
    .click();
  await first.getByLabel('选项 B', { exact: true }).fill('1,150');
  await first
    .getByLabel('手动题目题干')
    .fill('只汇总有地区名称的三组，一共多少元？');
  await first.getByLabel('已审核第 1 题').check();
  await press(p, '检查并发布');
  await p.locator('.release-review').waitFor();
  const warnings = p.locator('.release-review').getByRole('checkbox');
  if (await warnings.count()) await warnings.check();
  await after(p, '/publish', () => press(p, '确认发布'));
  await card(p).waitFor();
  const live = await read();
  assert.equal(live.draftId, null);
  assert.equal(live.live.lessons.length, 12);
  assert.equal(live.changes.length, 0);
  assert.equal(
    live.live.lessons.find((l) => l.title.includes('选择图形')).week,
    4,
  );
  console.log(
    'PASS · schedule, undo, dependency repair, isolated phone/English preview, question checks and publish',
  );
  await open(p);
  const b = await enter(teacher, { viewport: { width: 1280, height: 860 } });
  await open(b);
  await title(b).waitFor();
  await after(
    p,
    '/design',
    () => title(p).fill('Window A · objective'),
    'PATCH',
  );
  await title(b).fill('Window B · edited');
  await press(b, '保存草稿');
  await b.locator('.conflict-panel').waitFor();
  await b
    .locator('.conflict-panel')
    .getByText('Window A · objective', { exact: false })
    .first()
    .waitFor();
  assert.equal(
    (await read()).document.lessons[0].title,
    'Window A · objective',
  );
  await capture(b, 'studio-conflict');
  await press(b, '核对后以本地内容保存');
  await b.locator('.conflict-panel').waitFor({ state: 'hidden' });
  assert.equal((await read()).document.lessons[0].title, 'Window B · edited');
  await b.route('**/design', (r) =>
    r.request().method() === 'PATCH' ? r.abort() : r.fallback(),
  );
  await title(b).fill('Locally recovered');
  await press(b, '保存草稿');
  await b.locator('[role="alert"]').first().waitFor();
  await b.unroute('**/design');
  b.once('dialog', (d) => d.accept());
  await b.reload();
  await open(b);
  await b.getByText(/已取回本标签页未同步/).waitFor();
  assert.equal(await title(b).inputValue(), 'Locally recovered');
  await press(b, /返回/);
  await press(b, '保存并离开');
  await card(b).waitFor();
  assert.equal((await read()).document.lessons[0].title, 'Locally recovered');
  assert.notEqual((await read()).live.lessons[0].title, 'Locally recovered');
  await b.close();
  console.log(
    'PASS · autosave, 409 comparison, offline refresh recovery and private draft',
  );
  const mobile = await enter(teacher, {
    language: 'en',
    viewport: { width: 390, height: 844 },
  });
  await press(card(mobile), 'Design course');
  await unit(mobile, 'Locally recovered').waitFor();
  for (const width of [320, 390, 768, 1280]) {
    await mobile.setViewportSize({ width, height: 844 });
    await fits(mobile);
    if (width === 390) await capture(mobile, 'studio-mobile');
  }
  await mobile.setViewportSize({ width: 320, height: 820 });
  await unit(mobile, '地区汇总').click();
  await press(mobile, /Assessment · 2/);
  await fits(mobile);
  await press(mobile, 'Preview');
  await press(mobile, 'Simulate a mistake');
  await fits(mobile);
  await press(mobile, 'Exit preview');
  await press(mobile, /Back/);
  await press(mobile, 'Course kits');
  await mobile.locator('summary').filter({ hasText: 'Copy my course' }).click();
  await mobile.getByLabel(/Source course/).selectOption(courseId);
  const { courseId: copy } = await after(mobile, '/copy', () =>
    press(mobile, 'Copy to draft'),
  );
  assert.notEqual(copy, courseId);
  const clone = await request(
    '/courses/' + copy + '/design',
    undefined,
    teacher,
  );
  assert.equal(clone.document.lessons[0].title, live.live.lessons[0].title);
  assert.equal(clone.document.syllabus.memo, '');
  await press(mobile, /Back/);
  await press(mobile, 'New course');
  const blank = 'Blank ' + randomUUID().slice(0, 8);
  const form = mobile.locator('form.course-form');
  await form.locator('input').first().fill(blank);
  await press(form, 'Create and edit');
  await press(mobile, 'Syllabus');
  await mobile
    .getByLabel('Required topics, one per line')
    .fill('Collect data\nClean rows\nReport results');
  await mobile.locator('.topic-slots summary').click();
  await fits(mobile);
  await press(mobile, /Append to outline · 3/);
  await unit(mobile, 'Clean rows').waitFor();
  await press(mobile, /Undo/);
  await unit(mobile, 'Clean rows').waitFor({ state: 'detached' });
  await press(mobile, 'Syllabus');
  await mobile.getByLabel('Required topics, one per line').fill('');
  await press(mobile, 'Back to lessons');
  await press(mobile, /Add lesson$/);
  await mobile.getByLabel('Lesson title').fill('Introduction');
  await press(mobile, 'Review & publish');
  await mobile.locator('.release-review').getByRole('checkbox').check();
  await after(mobile, '/design/publish', () =>
    press(mobile, 'Confirm publication'),
  );
  await mobile.close();
  await p.close();
  console.log(
    'PASS · four viewport widths, English editing, private clone and blank publication',
  );
};
