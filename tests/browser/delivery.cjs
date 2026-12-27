const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { button, workshop } = require('./workshop.cjs');

module.exports = async function delivery(h) {
  const w = await workshop(h);
  const p = await w.open();
  const endpoint = h.api + '/nodes/' + w.nodes[0].id + '/assessments/answer';
  const card = p.locator('article.question').first();
  await card
    .getByRole('radio')
    .nth(
      (w.initial.document.lessons[0].questions[0].correctOptionIndex + 1) % 4,
    )
    .check();
  const submit = () => button(card, '提交答案').click();
  const stats = async () => (await w.teach(w.path + '/analytics')).summary;
  // Let the server commit and drop just the first receipt on its way back.
  let sent;
  await p.route(endpoint, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const response = await route.fetch();
    assert.ok(response.ok());
    sent = route.request().postDataJSON();
    await route.abort();
  });
  await submit();
  await p
    .getByText(/Failed to fetch|network error/i)
    .first()
    .waitFor();
  await p.unroute(endpoint);
  assert.ok(sent.requestId);
  assert.equal((await stats()).attempts, 1);
  const retry = async () => {
    const [r] = await Promise.all([
      p.waitForResponse(
        (r) => r.url() === endpoint && r.request().method() === 'POST',
      ),
      submit(),
    ]);
    assert.ok(r.ok());
    return r.request().postDataJSON();
  };
  assert.deepEqual(await retry(), sent);
  assert.equal((await stats()).attempts, 1);
  assert.notEqual((await retry()).requestId, sent.requestId);
  const after = await stats();
  assert.deepEqual(
    [after.attempts, after.firstTotal, after.firstCorrect],
    [2, 1, 0],
  );
  await p.close();
  console.log(
    'R01 · a lost answer receipt counts once and a deliberate retry counts twice',
  );

  const limit = 3 * 1024 * 1024;
  const d = await w.read();
  const original = d.document.lessons[0];
  const body = {
    draftId: d.draftId,
    expectedRevision: d.revision,
    baseRevision: d.liveRevision,
    document: d.document,
  };
  const lessons = (d.document.lessons = Array.from({ length: 100 }, (_, i) => ({
    ...original,
    title: 'Lesson ' + i,
    key: 'copy-' + i,
    example: '',
    questions: original.questions.map((q) => ({ ...q, itemKey: randomUUID() })),
  })));
  const chars = Math.floor(
    (limit - 10000 - Buffer.byteLength(JSON.stringify(body))) /
      (lessons.length * 3),
  );
  assert.ok(chars <= 12000 && chars > 6000);
  for (const unit of lessons) unit.example = '示'.repeat(chars);
  const updated = await w.save(d);
  const uri = w.path + '/design';
  const over = {
    ...body,
    draftId: updated.draftId,
    expectedRevision: updated.revision,
    document: {
      ...body.document,
      lessons: [...lessons, { ...lessons[0], key: 'extra' }],
    },
  };
  const rejected = await fetch(h.api + uri, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + w.teacher.accessToken,
    },
    body: JSON.stringify(over),
  });
  assert.equal(rejected.status, 413);
  const error = await rejected.json();
  assert.equal(error.maxBytes, limit);
  assert.match(error.message, /3 MiB/);
  assert.equal((await w.read()).revision, updated.revision);
  const t = await h.enter(w.teacher, { viewport: { width: 768, height: 870 } });
  let writes = 0;
  t.on('request', (r) => {
    if (r.url().endsWith(uri) && r.method() === 'PATCH') writes++;
  });
  await button(w.card(t), '课程设计').click();
  await t
    .locator('.draft-size')
    .getByText(/已接近/)
    .waitFor();
  await button(t, '编辑课节').click();
  await button(t, '复制课节').click();
  const warning = t.locator('.draft-size');
  await warning.getByText(/已暂停保存/).waitFor();
  assert.ok(await button(t, '保存草稿').isDisabled());
  assert.ok(await button(t, '检查并发布').isDisabled());
  await t.keyboard.press('Control+s');
  const [download] = await Promise.all([
    t.waitForEvent('download'),
    button(warning, /导出草稿备份/).click(),
  ]);
  const local = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(local.document.lessons.length, 101);
  assert.equal(local.document.lessons[0].example.length, chars);
  assert.deepEqual(Object.keys(local).sort(), [
    'createdAt',
    'document',
    'format',
    'type',
  ]);
  await t.waitForTimeout(2200); // longer than the autosave delay
  assert.equal(writes, 0);
  await button(t, /撤销/).click();
  await warning.getByText(/已接近/).waitFor();
  const title = t.getByLabel('课节名称', { exact: true });
  await title.fill('Recovered');
  const [ok] = await Promise.all([
    t.waitForResponse(
      (r) => r.url().endsWith(uri) && r.request().method() === 'PATCH',
    ),
    button(t, '保存草稿').click(),
  ]);
  assert.ok(ok.ok());
  const saved = await w.read();
  assert.equal(saved.document.lessons.length, 100);
  assert.ok(saved.document.lessons.some((unit) => unit.title === 'Recovered'));
  await t.close();
  console.log(
    'R04 · 3 MiB limit, server 413, autosave pause, local JSON backup, undo and resume',
  );
};
