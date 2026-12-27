const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
module.exports = async ({ register, request, enter, capture }) => {
  const teacher = await register('teacher');
  const course = await request(
    '/courses',
    { title: 'Settings ' + randomUUID().slice(0, 6), description: 'Original' },
    teacher,
  );
  const btn = (p, name) => p.getByRole('button', { name, exact: true });
  const open = async (p) => {
    const card = p.locator('[data-course-id="' + course.id + '"]');
    await btn(card, '教学管理').click();
    await btn(p, '课程设置').click();
    await p.getByLabel('课程简介').waitFor();
  };
  const p = await enter(teacher);
  await open(p);
  await p.getByLabel('课程简介').fill('Retain my notes on orders');
  await btn(p, '班级与名单').click();
  await btn(p, '课程设置').click();
  assert.equal(
    await p.getByLabel('课程简介').inputValue(),
    'Retain my notes on orders',
  );
  await p.reload();
  await open(p);
  assert.equal(
    await p.getByLabel('课程简介').inputValue(),
    'Retain my notes on orders',
  );
  const second = await enter(teacher);
  await open(second);
  await second.getByLabel('课程简介').fill('Another window');
  await btn(second, '保存课程设置').click();
  await second.getByText('更改已保存。').waitFor();
  await btn(p, '保存课程设置').click();
  await p.getByText('Another window', { exact: true }).waitFor();
  assert.equal(await btn(p, '保存课程设置').isDisabled(), true);
  assert.equal(
    await p.getByLabel('课程简介').inputValue(),
    'Retain my notes on orders',
  );
  await capture(p, 'course-settings-conflict');
  await btn(p, '放弃设置草稿').click();
  assert.equal(await p.getByLabel('课程简介').inputValue(), 'Another window');
  console.log(
    'PASS course setting drafts survive tabs and refresh, detect conflicts and allow explicit discard',
  );
};
