const assert = require('node:assert/strict');
const { button, workshop } = require('./workshop.cjs');
const { randomUUID } = require('node:crypto');
module.exports = async function sync(h) {
  const w = await workshop(h);
  const first = await w.open(0, { shareContext: true });
  const second = await w.open(0, {}, first);
  const other = await h.register('student');
  await w.enroll(other);
  const path = '/nodes/' + w.nodes[0].id + '/assessments';
  const [q1, q2] = w.initial.document.lessons[0].questions;
  const read = (who) => h.request(path, undefined, who);
  const [, target] = await read(w.student);
  const one = first.locator('article.question').first();
  const two = first.locator('article.question').nth(1);
  const choice = two.getByRole('radio').nth(q2.correctOptionIndex);
  await choice.check();
  const pass = second.locator('article.question').first();
  await pass.getByRole('radio').nth(q1.correctOptionIndex).check();
  await button(pass, '提交答案').click();
  await one.getByText('已通过', { exact: true }).waitFor();
  assert(await choice.isChecked());
  assert.equal((await read(other))[0].passed, false);
  const ctx = first.context();
  await ctx.setOffline(true);
  try {
    const body = {
      requestId: randomUUID(),
      questionId: target.id,
      selectedOptionIndex: (q2.correctOptionIndex + 1) % 4,
    };
    const submit = () => h.request(path + '/answer', body, w.student);
    const [a, b] = await Promise.all([submit(), submit()]);
    assert.equal(a.isCorrect, false);
    assert.equal(a.attemptId, b.attemptId);
  } finally {
    await ctx.setOffline(false);
  }
  await two.getByText(/上次未答对/).waitFor({ timeout: 16000 });
  assert(await choice.isChecked());
  const both = [first, second];
  for (const p of both)
    await p
      .locator('article.question')
      .nth(1)
      .getByRole('radio')
      .nth(q2.correctOptionIndex)
      .check();
  // Hold each window's request until both have actually submitted. They have
  // different request IDs but only the first correct answer can count.
  let count = 0,
    release;
  const bothArrived = new Promise((r) => {
    release = r;
  });
  const route = '**' + path + '/answer';
  for (const p of both)
    await p.route(route, async (r) => {
      if (r.request().method() !== 'POST') return r.fallback();
      if (++count === 2) release();
      await bothArrived;
      await r.continue();
    });
  let timeout;
  try {
    const status = await Promise.race([
      Promise.all(
        both.map(async (p) => {
          const [res] = await Promise.all([
            p.waitForResponse(
              (r) =>
                r.url().endsWith(path + '/answer') &&
                r.request().method() === 'POST',
            ),
            button(p.locator('article.question').nth(1), '提交答案').click(),
          ]);
          return res.status();
        }),
      ),
      new Promise((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error('Two-window submission timeout')),
          12000,
        );
      }),
    ]);
    assert.deepEqual(status.sort(), [201, 400]);
  } finally {
    clearTimeout(timeout);
    release();
  }
  for (const p of both) {
    await p
      .getByText('该节点已掌握，无需重复作答。', { exact: true })
      .waitFor();
    await button(p, /再练一次/).waitFor();
    assert.equal(await button(p, '提交答案').count(), 0);
  }
  assert((await read(other)).every((q) => !q.passed && !q.retry));
  const r = await w.teach(w.path + '/analytics');
  assert.deepEqual(
    [
      r.summary.attempts,
      r.summary.firstTotal,
      r.summary.firstCorrect,
      r.summary.unresolved,
      r.summary.completed,
    ],
    [3, 2, 1, 0, 1],
  );
  await ctx.close();
  console.log(
    'PASS · B05 same-account tabs, saved choice, offline reconnection, simultaneous correct answers and separate learner',
  );
};
