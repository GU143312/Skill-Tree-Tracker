const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { button, workshop } = require('./workshop.cjs');

module.exports = async function privacy(h) {
  const w = await workshop(h, 'library-joins', (lessons) => {
    const lesson = lessons[0];
    const warmup = {
      ...lesson,
      title: 'Warm-up',
      key: 'warmup',
      type: 'self',
      questions: [],
    };
    lesson.rubric = [{ label: 'Reconcile totals', points: 100 }];
    lessons.unshift(warmup);
  });
  const pass = randomUUID();
  const peer = await h.request('/auth/register', {
    role: 'student',
    email: randomUUID() + '@example.test',
    password: pass,
    displayName: 'Peer ' + randomUUID().slice(0, 8),
  });
  await w.enroll(peer);
  const which = w.nodes.findIndex((n) => n.title !== 'Warm-up');
  assert(which >= 0);
  const p = await w.open(which);
  const score = p.locator('.self-check input[type=number]');
  const box = p.locator('.self-check input[type=checkbox]').first();
  const note = p.locator('.study-tools textarea');
  const recovery = p.locator('.draft-recovery');
  const draft = 'Local only ' + randomUUID();
  await box.check();
  await score.fill('87');
  await button(p, '写笔记').click();
  await note.fill(draft);
  const change = async (fn) => {
    const s = await w.read();
    const lesson = s.document.lessons.find((l) => l.key !== 'warmup');
    fn(lesson);
    await w.publish(await w.save(s));
  };
  await change((l) => {
    l.requires = ['warmup'];
  });
  await recovery.waitFor({ timeout: 16000 });
  assert(
    (await recovery.getByRole('textbox').first().inputValue()).includes(
      '87 / 100',
    ),
  );
  assert.equal(await score.count(), 0);
  await change((l) => {
    l.requires = [];
  });
  await recovery.waitFor({ state: 'detached', timeout: 16000 });
  assert.equal(await score.inputValue(), '87');
  assert(await box.isChecked());
  assert.equal(await note.inputValue(), draft);
  await change((l) => {
    l.rubric[0].label = 'Explain assumptions';
  });
  await recovery.waitFor({ timeout: 16000 });
  const old = await recovery.getByRole('textbox').first().inputValue();
  assert(old.includes('Reconcile totals') && old.includes('87 / 100'));
  await p.locator('.self-check input[type=number]:enabled').waitFor();
  assert.equal(await score.inputValue(), '0');
  assert.equal(await box.isChecked(), false);
  await change((l) => {
    l.rubric[0].label = 'Reconcile totals';
  });
  await recovery.waitFor({ state: 'detached', timeout: 16000 });
  assert.equal(await score.inputValue(), '87');
  await button(p, '保存自检').click();
  await p.getByText('自检已保存').waitFor();
  const path = '/learning/nodes/' + w.nodes[which].id;
  const getCheck = (who) => h.request(path + '/check', undefined, who);
  assert.deepEqual((await getCheck(w.student)).scores, [87]);
  assert.deepEqual((await getCheck(peer)).scores, [0]);
  await change((l) => {
    l.rubric[0].label = 'Explain assumptions';
  });
  await p
    .locator('.self-check')
    .getByText('Explain assumptions')
    .waitFor({ timeout: 16000 });
  await score.fill('22');
  await button(p, '保存自检').click();
  await p.getByText('自检已保存').waitFor();
  await change((l) => {
    l.rubric[0].label = 'Reconcile totals';
  });
  await p
    .locator('.self-check')
    .getByText('Reconcile totals')
    .waitFor({ timeout: 16000 });
  await p.locator('.self-check input[type=number]:enabled').waitFor();
  assert.equal(await score.inputValue(), '87');
  const course = await w.teach(w.path + '/design');
  assert(!JSON.stringify(course).includes(draft));
  assert.equal(await note.inputValue(), draft);
  let confirm = false;
  p.once('dialog', async (d) => {
    confirm = true;
    await d.accept();
  });
  await button(p, /返回课程/).click();
  await button(p, '退出登录').click();
  assert(confirm);
  await p.getByLabel('邮箱').fill(peer.user.email);
  await p.getByLabel('密码').fill(pass);
  await button(p, '登录').click();
  await p.getByPlaceholder('搜索课程').fill(w.title);
  await button(w.card(p), '查看官方树').click();
  await button(p, '节点列表').click();
  await p
    .getByRole('button', { name: w.nodes[which].title, exact: false })
    .first()
    .click();
  await p.locator('.self-check input[type=number]:enabled').waitFor();
  assert.equal(await score.inputValue(), '0');
  assert.equal(await box.isChecked(), false);
  await button(p, '写笔记').click();
  assert.equal(await note.inputValue(), '');
  assert.equal(await recovery.count(), 0);
  assert.equal(
    await p.evaluate(
      (value) =>
        [sessionStorage, localStorage].some((st) =>
          Object.values(st).some((entry) => entry.includes(value)),
        ),
      draft,
    ),
    false,
  );
  await p.close();
  console.log(
    'PASS · B02/R02 prerequisite lock, task-specific rubric 87 → 22 → 87, unsaved note, explicit discard and account switch',
  );
};
