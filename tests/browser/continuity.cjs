const assert = require('node:assert/strict');
const { button, workshop } = require('./workshop.cjs');

module.exports = async function continuity(h) {
  const { request, enter } = h;
  const w = await workshop(h, 'library-joins', (lessons) => {
    const qs = lessons[0].questions;
    qs[1].prompt = qs[0].prompt;
  });
  const qs = w.initial.document.lessons[0].questions;
  const route = '/nodes/' + w.nodes[0].id + '/assessments';
  const questions = () => request(route, undefined, w.student);
  const pages = [];
  const study = async () => {
    const p = await w.open();
    pages.push(p);
    await p.locator('.self-check input:enabled').first().waitFor();
    await p.locator('article.question').first().waitFor();
    return p;
  };
  const failures = [];
  async function check(name, test) {
    try {
      await test();
      console.log('PASS · ' + name);
    } catch (e) {
      failures.push(name + ' · ' + e.message.slice(0, 240));
    }
  }
  const s = await study(),
    other = await study();
  async function answer(i, good) {
    const item = other.locator('article.question').nth(i);
    await item
      .getByRole('radio')
      .nth((qs[i].correctOptionIndex + (good ? 0 : 1)) % 4)
      .check();
    const [res] = await Promise.all([
      other.waitForResponse(
        (r) =>
          r.url().endsWith(route + '/answer') &&
          r.request().method() === 'POST',
      ),
      button(item, '提交答案').click(),
    ]);
    assert.ok(res.ok());
  }
  await answer(0, true);
  await answer(1, false);
  await other.close();
  await check(
    'B05 · focus refreshes the same learner’s question status',
    async () => {
      const pending = s.waitForResponse(
        (r) => r.url().endsWith(w.tree) && r.request().method() === 'GET',
      );
      await s.bringToFront();
      await s.evaluate(() => window.dispatchEvent(new Event('focus')));
      await pending;
      assert.equal((await questions())[0].passed, true);
      await s
        .locator('article.question')
        .first()
        .getByText('已通过', { exact: true })
        .waitFor();
      assert.equal(
        await button(s.locator('article.question').first(), '提交答案').count(),
        0,
      );
      await s
        .locator('article.question')
        .nth(1)
        .getByText(/上次未答对/)
        .waitFor();
    },
  );
  await check(
    'B03 · duplicate prompt drills into the exact second question',
    async () => {
      const t = await enter(w.teacher);
      pages.push(t);
      await button(w.card(t), '教学管理').click();
      await button(t, '节点与错题').click();
      const miss = t.locator('.miss-row').first();
      await miss.waitFor();
      const report = await w.teach(w.path + '/analytics');
      const [, second] = await questions();
      assert.deepEqual(
        report.questions.filter((q) => q.incorrect).map((q) => q.id),
        [second.id],
      );
      await miss.press('Enter');
      await t.locator('#distractors:focus').waitFor();
      await button(t, '起草题目修订').click();
      await t.locator('.quiz-editor:focus').waitFor();
      assert.equal(
        await t.locator('.quiz-editor:focus').getAttribute('id'),
        'quiz-1',
      );
      await t.close();
    },
  );
  await check(
    'B02 · keep and save an unsaved checklist across a title change',
    async () => {
      const box = s.locator('.self-check input[type=checkbox]').first();
      await box.check();
      const next = await w.read();
      next.document.lessons[0].title += ' Revised';
      await w.publish(await w.save(next));
      await s
        .locator('h2')
        .filter({ hasText: 'Revised' })
        .first()
        .waitFor({ timeout: 16000 });
      await s.locator('.self-check input:enabled').first().waitFor();
      assert.equal(await box.isChecked(), true);
      await button(s, '保存自检').click();
      await s.getByText('自检已保存').waitFor();
      const saved = await request(
        '/learning/nodes/' + w.nodes[0].id + '/check',
        undefined,
        w.student,
      );
      assert.equal(saved.checked[0], true);
    },
  );
  await check(
    'B02 · recover a private note draft after retirement and restore',
    async () => {
      await button(s, '写笔记').click();
      const note = s.locator('.study-tools textarea');
      await note.fill('My local draft');
      const current = await w.read();
      const snapshot = await w.teach(w.tree + '/versions', {
        name: 'Before retirement',
      });
      const u = current.document.lessons[0];
      u.key = 'replacement';
      u.title += ' Replacement';
      u.questions.forEach((q) => delete q.itemKey);
      await w.publish(await w.save(current));
      await note.waitFor({ state: 'detached', timeout: 16000 });
      const target = w.tree + '/versions/' + snapshot.id;
      const { impact } = await w.teach(target + '/preview');
      await w.teach(target + '/restore', {
        expectedRevision: impact.revision,
        impactToken: impact.impactToken,
      });
      await Promise.all([
        s.waitForResponse(
          (r) => r.url().endsWith(w.tree) && r.request().method() === 'GET',
        ),
        button(s, '刷新').click(),
      ]);
      await button(s, /Replacement/)
        .first()
        .waitFor({ state: 'detached' });
      if (!(await s.locator('.study-tools').count()))
        await s.getByRole('button', { name: w.nodes[0].title }).first().click();
      if (!(await note.count()))
        await button(s, /写笔记|查看笔记|继续笔记/)
          .first()
          .click();
      assert.equal(await note.inputValue(), 'My local draft');
      await button(s, '保存笔记').click();
      await s.getByText('个人记录已保存。').waitFor();
    },
  );
  await check(
    'B02 · changed tasks never take over a previous unsaved self-check',
    async () => {
      const box = s.locator('.self-check input[type=checkbox]').nth(1);
      await box.check();
      const current = await w.read();
      const original = current.document.lessons[0].task;
      current.document.lessons[0].task =
        'Verify the new task before submitting';
      await w.publish(await w.save(current));
      const recovery = s.locator('.draft-recovery');
      await recovery.waitFor({ timeout: 16000 });
      assert.ok(
        (await recovery.getByRole('textbox').inputValue()).includes(original),
      );
      assert.equal(await box.isChecked(), false);
      await recovery.getByText('对照新任务与检查项').click();
      await recovery
        .getByText('Verify the new task before submitting')
        .waitFor();
      const back = await w.read();
      back.document.lessons[0].task = original;
      await w.publish(await w.save(back));
      await recovery.waitFor({ state: 'detached', timeout: 16000 });
      assert.equal(await box.isChecked(), true);
      await button(s, '保存自检').click();
      await s.getByText('自检已保存').waitFor();
    },
  );
  const followReport = async () => {
    const t = await enter(w.teacher, {
      viewport: { width: 1280, height: 860 },
    });
    pages.push(t);
    await button(w.card(t), '教学管理').click();
    await button(t, '节点与错题').click();
    await t.locator('.miss-row').first().press('Enter');
    await t.locator('#distractors:focus').waitFor();
    await button(t, '起草题目修订').click();
    return t;
  };
  await check(
    'B03 · renamed and reordered questions keep their exact target; publication shows the scoring impact',
    async () => {
      const d = await w.read();
      const [lesson] = d.document.lessons;
      lesson.questions.reverse();
      lesson.questions[0].prompt = 'Which row remains after the join?';
      lesson.questions[0].correctOptionIndex =
        (lesson.questions[0].correctOptionIndex + 1) % 4;
      lesson.mastery = 'keep';
      await w.save(d);
      const t = await followReport();
      await t.locator('#quiz-0:focus').waitFor();
      assert.equal(
        await t.locator('#quiz-0').getByLabel('手动题目题干').inputValue(),
        lesson.questions[0].prompt,
      );
      await button(t, '检查并发布').click();
      const score = t.locator('[data-impact=scoring]');
      await score.getByText('Q2 → Q1 · 题干 / 正确答案').waitFor();
      await score.getByText(/沿用掌握时，1 人/).waitFor();
      await h.capture(t.locator('.release-review'), 'release-scoring');
      await t.close();
    },
  );
  await check(
    'B03 · an unlinked older question keeps its content and asks for review; a deleted item never moves to its neighbour',
    async () => {
      const d = await w.read();
      const [lesson] = d.document.lessons;
      delete lesson.questions[0].itemKey;
      const saved = await w.save(d);
      assert(saved.issues.some((i) => i.code === 'identity'));
      const t = await followReport();
      await t.getByText(/旧草稿中有题目无法唯一对应/).waitFor();
      assert.equal(await t.locator('.studio').count(), 0);
      await button(t, '课程设计').click();
      await button(t, '核对题目').press('Enter');
      await t.locator('#quiz-0:focus').waitFor();
      assert.equal(
        await t.locator('#quiz-0').getByLabel('手动题目题干').inputValue(),
        lesson.questions[0].prompt,
      );
      await button(t, '确认为新题并重新审核').waitFor();
      await t.close();
      saved.document.lessons[0].questions.shift();
      await w.save(saved);
      const next = await followReport();
      await next.getByText(/题组已更新，或该题已从草稿中移除/).waitFor();
      assert.equal(await next.locator('.studio').count(), 0);
      assert.equal((await w.read()).document.lessons[0].questions.length, 1);
      await next.close();
    },
  );
  await check(
    'Correction · finish the exact item and return to the selected day, course and 28-day filter',
    async () => {
      const p = await enter(w.student);
      pages.push(p);
      const charts = p.locator('.study-plots');
      const course = charts.getByLabel('图表课程');
      await course.selectOption(w.tree.split('/').at(-1));
      await button(charts, '学习复盘').click();
      await button(charts, '近 28 天').click();
      const bars = charts.locator('.date-bar');
      await bars.nth(27).waitFor();
      await charts
        .locator('.date-bar[aria-label*="2 次提交"]')
        .first()
        .press('Enter');
      const date = async () =>
        (
          await charts
            .locator('.date-bar[aria-pressed="true"]')
            .getAttribute('aria-label')
        ).slice(0, 10);
      const initial = await date();
      await charts.locator('.daily-mistakes summary').click();
      await button(charts, /去订正/).press('Enter');
      const article = p.locator('article.focus-question');
      await article.getByRole('radio').nth(qs[1].correctOptionIndex).check();
      const [out] = await Promise.all([
        p.waitForResponse(
          (r) =>
            r.url().endsWith(route + '/answer') &&
            r.request().method() === 'POST',
        ),
        button(article, '提交答案').click(),
      ]);
      assert.equal((await out.json()).isCorrect, true);
      await button(p, /返回课程/).click();
      await charts.getByText('当前没有待订正题目。').waitFor();
      assert.equal(await bars.count(), 28);
      assert.equal(await date(), initial);
      assert.equal(await course.inputValue(), w.tree.split('/').at(-1));
      const r = await w.teach(w.path + '/analytics');
      assert.deepEqual(
        [
          r.summary.attempts,
          r.summary.firstCorrect,
          r.summary.firstTotal,
          r.summary.unresolved,
        ],
        [3, 1, 2, 0],
      );
      await p.close();
    },
  );
  if (failures.length) throw new Error(failures.join('\n'));
  for (const p of pages) if (!p.isClosed()) await p.close();
};
