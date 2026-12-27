const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: pause } = require('node:timers/promises');

module.exports = async function graph({
  request,
  register,
  enter,
  restart,
  capture,
}) {
  const teacher = await register('teacher'),
    student = await register('student'),
    peer = await register('student');
  const title = 'Web Design ' + randomUUID().slice(0, 6);
  const course = await request('/courses', { title }, teacher);
  const base = '/trees/' + course.officialTree.id;
  const add = (title, x) =>
    request(
      base + '/nodes',
      {
        title,
        metadata: {
          position: { x, y: 100 },
          subtitle: 'Hello',
          description: 'Sample',
        },
      },
      teacher,
    );
  const a = await add('Intro Alpha', 10),
    b = await add('Advanced Beta', 480);
  await request(
    base + '/edges',
    { sourceNodeId: a.id, targetNodeId: b.id },
    teacher,
  );
  await request(
    '/nodes/' + a.id + '/assessments/manual',
    {
      prompt: 'Select one',
      options: ['One', 'Two', 'Three', 'Four'],
      correctOptionIndex: 0,
    },
    teacher,
  );
  await request(
    '/courses/' + course.id + '/status',
    { status: 'published' },
    teacher,
    'PATCH',
  );
  const lesson = async (auth) =>
    (await request(base, undefined, auth)).nodes.find((n) => n.id === a.id);
  const intro = (p) =>
    p.locator('.react-flow__node').filter({ hasText: 'Intro Alpha' }).first();
  const button = (page, name) =>
    page.getByRole('button', { name, exact: true });
  const synced = (p) =>
    p.getByText('已同步', { exact: true }).first().waitFor({ timeout: 20000 });
  const open = async (auth) => {
    const p = await enter(auth);
    const card = p.locator('[data-course-id="' + course.id + '"]');
    await button(card, auth === teacher ? '进入官方树' : '查看官方树').click();
    await intro(p).waitFor();
    await synced(p);
    return p;
  };
  async function drag(p, dx, dy) {
    const box = await intro(p).boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 12 });
    await p.mouse.up();
    return box;
  }
  const t = await open(teacher),
    s = await open(student);
  await t.locator('.react-flow__edge').first().waitFor({ state: 'attached' });
  await s.locator('.react-flow__edge').first().waitFor({ state: 'attached' });
  const edge = await t
    .locator('.react-flow__edge-interaction')
    .first()
    .boundingBox();
  await t.mouse.click(edge.x + edge.width / 2, edge.y + edge.height / 2);
  const [del] = await Promise.all([
    t.waitForResponse((r) => r.request().method() === 'DELETE'),
    button(t, '删除当前连线').click(),
  ]);
  assert.equal(del.status(), 200);
  await Promise.all(
    [t, s].map((p) =>
      p
        .locator('.react-flow__edge')
        .first()
        .waitFor({ state: 'detached', timeout: 6000 }),
    ),
  );
  assert.equal((await request(base, undefined, teacher)).edges.length, 0);
  const third = await open(peer);
  await pause(350);
  assert.equal(await third.locator('.react-flow__edge').count(), 0);
  console.log(
    'PASS deleted edges stay deleted for both sessions and new arrivals',
  );
  const before = await intro(t).boundingBox();
  const old = await drag(s, 30, 80);
  await pause(250);
  assert(
    Math.abs((await intro(s).boundingBox()).y - old.y - 80) < 6,
    'local layout moves',
  );
  assert(
    Math.abs((await intro(t).boundingBox()).y - before.y) < 1,
    'teacher unaffected by local drag',
  );
  await intro(s).click();
  await s.getByRole('radio').first().check();
  const submit = button(s, '提交答案');
  const [first] = await Promise.all([
    s.waitForResponse((r) => r.url().endsWith('/answer')),
    submit.click(),
  ]);
  assert.equal(first.status(), 201);
  await s.getByText(/无需重复作答/).waitFor();
  assert(!(await submit.isVisible()));
  await pause(450);
  assert(
    Math.abs((await intro(t).boundingBox()).y - before.y) < 1,
    'no layout broadcast with answers',
  );
  assert.equal((await lesson(student)).status, 'mastered');
  assert.equal((await lesson(peer)).status, 'available');
  assert.equal((await lesson(teacher)).status, 'available');
  await capture(s, 'graph-student');
  console.log(
    'PASS local arrangement, individual completion and no repeat submission',
  );
  await restart();
  await Promise.all([s, t, third].map(synced));
  await pause(200);
  for (const p of [s, t, third])
    assert.equal(await p.locator('.react-flow__edge').count(), 0);
  console.log('PASS collaboration reconnects after restart');
  const patchReply = () =>
    t.waitForResponse(
      (r) =>
        r.request().method() === 'PATCH' && r.url().endsWith('/nodes/' + a.id),
    );
  await t.route(
    '**/nodes/' + a.id,
    (route) =>
      route.fulfill({
        status: 503,
        json: { message: 'Test save interrupted' },
      }),
    { times: 1 },
  );
  await drag(t, 20, 55);
  await t.getByText(/Test save interrupted/).waitFor();
  assert.deepEqual((await lesson(teacher)).metadata.position, {
    x: 10,
    y: 100,
  });
  assert.equal(await button(t, '撤销').isEnabled(), false);
  console.log(
    'PASS failed write leaves the original position and an empty undo stack',
  );
  const [moved] = await Promise.all([patchReply(), drag(t, 20, 55)]);
  const payload = moved.request().postDataJSON();
  assert.deepEqual(Object.keys(payload.metadata), ['position']);
  assert(!('title' in payload));
  assert.equal(moved.status(), 200);
  await button(t, '撤销').waitFor();
  await intro(t).click();
  await t.getByPlaceholder('请输入节点标题').fill('Revised Alpha');
  await t.getByPlaceholder('请输入副标题').fill('');
  await t.getByPlaceholder('请输入节点描述').fill('');
  const [saved] = await Promise.all([
    patchReply(),
    button(t, '保存节点信息').click(),
  ]);
  assert.equal(saved.status(), 200);
  await t
    .locator('.react-flow__node')
    .filter({ hasText: 'Revised Alpha' })
    .waitFor();
  await Promise.all([patchReply(), button(t, '撤销').click()]);
  const current = await lesson(teacher);
  assert.equal(current.title, 'Revised Alpha');
  assert.equal(current.metadata.subtitle, '');
  assert.equal(current.metadata.description, '');
  assert.deepEqual(current.metadata.position, { x: 10, y: 100 });
  await third
    .locator('.react-flow__node')
    .filter({ hasText: 'Revised Alpha' })
    .waitFor({ timeout: 6000 });
  await capture(t, 'graph-teacher');
  await Promise.all([patchReply(), button(t, '重做').click()]);
  const next = await lesson(teacher);
  assert.notDeepEqual(next.metadata.position, current.metadata.position);
  assert.equal(next.title, current.title);
  await s.reload();
  await button(
    s.locator('[data-course-id="' + course.id + '"]'),
    '查看官方树',
  ).click();
  await s
    .locator('.react-flow__node')
    .filter({ hasText: 'Revised Alpha' })
    .click();
  await s.getByText(/无需重复作答/).waitFor();
  console.log(
    'PASS movement, undo/redo, field clearing, independent progress after reload',
  );
  for (const p of [s, t, third]) await p.close();
};
