const assert = require('node:assert/strict');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');

module.exports = async function learning({
  register,
  request,
  enter,
  capture,
}) {
  const button = (p, name) =>
    p.getByRole('button', { name, exact: typeof name === 'string' });
  const fit = async (p) =>
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      'Unexpected horizontal page scroll',
    );
  const after = async (p, url, action) => {
    const [r] = await Promise.all([
      p.waitForResponse(
        (res) =>
          res.url().includes(url) && res.request().method() !== 'OPTIONS',
      ),
      action(),
    ]);
    assert(r.ok(), url + ' ' + r.status());
    return r.json();
  };
  const teacher = await register('teacher');
  const student = await register('student');
  const title = 'Geometry ' + randomUUID().slice(0, 8);
  const course = await request(
    '/courses',
    { title, description: 'Shapes and angles', audience: 'enrolled' },
    teacher,
  );
  const url = '/trees/' + course.officialTree.id;
  const add = (title, x) =>
    request(
      url + '/nodes',
      {
        title,
        metadata: { position: { x, y: 0 }, description: 'Hands-on lesson' },
      },
      teacher,
    );
  const a = await add('Triangles', 0);
  const b = await add('Area', 300);
  await request(
    url + '/edges',
    { sourceNodeId: a.id, targetNodeId: b.id },
    teacher,
  );
  await request(
    '/nodes/' + a.id + '/assessments/manual',
    {
      prompt: 'How many sides does a triangle have?',
      options: ['3', '4', '5', '6'],
      correctOptionIndex: 0,
      difficulty: 'easy',
      hint: 'Count the vertices.',
      explanation: 'Three edges join three vertices.',
    },
    teacher,
  );
  const card = (p) => p.locator('[data-course-id="' + course.id + '"]');
  const t = await enter(teacher, { viewport: { width: 1280, height: 860 } });
  await after(t, '/status', () =>
    card(t).locator('select').first().selectOption('published'),
  );
  await button(card(t), '教学管理').click();
  await button(t, '班级与名单').click();
  await t.getByLabel('班级名称').fill('周三班');
  await t.getByLabel('目标日期（选填）').fill('2032-01-01');
  await button(t, '创建班级').click();
  await t.getByLabel('加入班级').selectOption({ label: '周三班' });
  await t.getByLabel('学生注册邮箱').fill(student.user.email);
  await button(t, '加入名单').click();
  const newMember = t
    .locator('.roster-row.person')
    .filter({ hasText: student.user.email });
  await newMember.waitFor();
  assert.match(await newMember.innerText(), /ST-[0-9A-F]{12}/);
  await fit(t);
  await capture(t, 'class-roster');
  const s = await enter(student, { viewport: { width: 390, height: 844 } });
  const back = () =>
    after(s, '/learning/overview', () => button(s, /返回课程/).click());
  await card(s).waitFor();
  await s.getByPlaceholder('搜索课程').fill(title);
  await fit(s);
  await button(card(s), '查看官方树').click();
  await button(s, '节点列表').click();
  const target = button(s, /Area/);
  await target.first().focus();
  await s.keyboard.press('Enter');
  await s.locator('.prereq-notice').waitFor();
  await button(s, '展开面板').click();
  await button(s, '设为目标').click();
  await button(s, '取消目标').waitFor();
  await fit(s);
  await button(s, /↖ Triangles/).click();
  await button(s, '写笔记').click();
  await s.getByLabel('私人笔记').fill('Count edges before computing the area.');
  let notice = '';
  s.once('dialog', async (d) => {
    notice = d.message();
    await d.dismiss();
  });
  await button(s, /返回课程/).click();
  assert.match(notice, /未保存/);
  assert.equal(
    await s.getByLabel('私人笔记').inputValue(),
    'Count edges before computing the area.',
  );
  await button(s, '保存笔记').click();
  await s.getByText('个人记录已保存。').waitFor();
  await button(s, '收藏').click();
  await button(s, '已收藏').waitFor();
  await capture(s, 'mobile-lesson');
  const answer = async (i) => {
    await s.locator('article.question').getByRole('radio').nth(i).check();
    return after(s, '/answer', () => button(s, '提交答案').click());
  };
  assert.equal((await answer(1)).isCorrect, false);
  await s
    .getByText(/Count the vertices/)
    .first()
    .waitFor();
  await fit(s);
  const wrong = await back();
  assert.equal(await s.getByPlaceholder('搜索课程').inputValue(), title);
  assert.equal(wrong.mistakes.filter((m) => !m.resolved).length, 1);
  assert.equal(
    wrong.trees.find((v) => v.treeId === course.officialTree.id).goal.id,
    b.id,
  );
  await button(s, /错题本/).click();
  await button(s, '重新作答').click();
  assert.equal((await answer(0)).isCorrect, true);
  await s.getByText(/无需重复作答/).waitFor();
  await s
    .getByText(/Three edges join three vertices/)
    .first()
    .waitFor();
  await button(s, /下一节.*Area/).waitFor();
  const passed = await back();
  assert.equal(passed.mistakes.filter((m) => m.resolved).length, 1);
  await button(s, '已订正').click();
  await button(s, '再次练习').click();
  await s.locator('input[name="practice"]').first().check();
  await button(s, '检查练习答案').click();
  await s.getByText(/练习正确/).waitFor();
  await back();
  await button(s, /笔记与收藏/).click();
  await s.getByText('Count edges before computing the area.').waitFor();
  await button(s, '已收藏').click();
  await fit(s);
  await button(s, '我的课程').click();
  await button(card(s), '创建个人路径').click();
  await button(s, '节点列表').click();
  await button(s, /Triangles/)
    .first()
    .click();
  await after(s, '/complete', () => button(s, '标记为已学完').click());
  const plans = await back();
  const official = plans.trees.find((v) => v.treeId === course.officialTree.id);
  assert.equal(official.completed, 1);
  assert.equal(official.next.id, b.id);
  assert.equal(
    plans.trees.filter((v) => v.courseId === course.id && v.completed === 1)
      .length,
    2,
  );
  console.log(
    'PASS mobile goal, keyboard prerequisite, private note, saved item, correction, practice and personal path',
  );
  await button(t, '学习进度').click();
  await button(t, '刷新').click();
  await t.getByLabel('班级范围').selectOption({ label: '周三班' });
  await button(t, student.user.displayName).waitFor();
  await t.getByLabel('课程版本').selectOption({ index: 1 });
  await t.getByText(/历史题组 · 当前班级/).waitFor();
  await button(t, student.user.displayName).click();
  await t
    .getByText(/2 次作答/)
    .first()
    .waitFor();
  const [download] = await Promise.all([
    t.waitForEvent('download'),
    button(t, '导出成绩 CSV').click(),
  ]);
  const csv = fs.readFileSync(await download.path(), 'utf8');
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(csv.trim().split('\r\n').length, 2);
  assert(
    csv.includes(
      '"' +
        student.user.displayName +
        '","周三班","1","2","50%","1","1","0","1","0%","2","0"',
    ),
  );
  assert(!csv.includes('Count edges'));
  await button(t, '节点与错题').click();
  await t.getByText(/最常选错.*4/).waitFor();
  await fit(t);
  await capture(t, 'class-metrics');
  await t.setViewportSize({ width: 360, height: 800 });
  await fit(t);
  console.log(
    'PASS class setup, filtered version report, common mistake and CSV on the same two official attempts',
  );
  const login = await enter(null, {
    language: 'en',
    locale: 'en-US',
    viewport: { width: 320, height: 760 },
  });
  await button(login, 'New here? Create an account').click();
  await login
    .getByLabel('Display name')
    .fill('Test' + randomUUID().slice(0, 8));
  await login.getByLabel('Email').fill(randomUUID() + '@example.test');
  await login.getByLabel('Password').fill(randomUUID());
  await fit(login);
  await button(login, 'Register').click();
  await button(login, 'Log Out').click();
  await button(login, 'Login').waitFor();
  await login.locator('select.language').selectOption('zh-CN');
  await button(login, '登录').waitFor();
  await login.reload();
  await button(login, '登录').waitFor();
  assert.equal(
    await login.evaluate(() => localStorage.getItem('skill-tree-auth')),
    null,
  );
  await fit(login);
  console.log(
    'PASS English sign-up on a narrow screen, logout, language change and reload',
  );
};
