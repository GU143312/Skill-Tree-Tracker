import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { fixture, type Classroom, type Graph, type Entity } from './fixture';
import { workshop } from './workshop';
import { documentSchema } from '../src/design/document';
import { getKit } from '../src/design/kits';

describe('Course continuity across publication and recovery', () => {
  let f: Classroom;
  beforeAll(async () => {
    f = await fixture();
  }, 20000);
  afterAll(async () => f?.app.close());

  it('B01 edits feedback without losing a partial pass, a mistake, first tries or the original explanation', async () => {
    const w = await workshop(f);
    await w.study();
    await f.answer(f.alice, w.node, w.q[1], (w.correct[1] + 1) % 4);
    const original = await w.report();
    expect(original.summary.firstCorrect).toBe(3);
    expect(original.summary).toMatchObject({
      started: 2,
      completed: 1,
      firstTotal: 4,
      attempts: 5,
      unresolved: 1,
    });
    const d = await w.read();
    const [one, two] = d.document.lessons[0].questions;
    one.explanation = 'New explanation';
    one.difficulty = one.difficulty === 'hard' ? 'easy' : 'hard';
    two.target = 'Identify the correct join';
    two.hint = 'New hint';
    two.feedback[0] = 'New feedback';
    const changed = await w.save(d);
    const second = await w.publish(changed);
    const [passed, open] = await w.questions();
    expect(passed).toMatchObject({
      id: w.q[0].id,
      passed: true,
      explanation: one.explanation,
    });
    expect(open).toMatchObject({ id: w.q[1].id, retry: true, hint: two.hint });
    expect(changed.changes[0]).toMatchObject({
      completions: 1,
      inProgress: 1,
      unresolved: 1,
      retake: 0,
    });
    expect((await w.report()).summary).toEqual(original.summary);
    const archive = await w.report('?snapshotId=' + w.first);
    expect(archive.questions).toEqual(original.questions);
    expect(
      (await w.report()).questions.find((q) => q.id === open.id)?.feedback[0],
    ).toBe('New feedback');
    expect(
      (await f.answer(f.alice, w.node, open, w.correct[1])).nodeStatus,
    ).toBe('mastered');
    expect((await w.report()).summary).toMatchObject({
      attempts: 6,
      firstTotal: 4,
      completed: 2,
      unresolved: 0,
    });
    const preview = await w.preview(w.first);
    expect(preview.changes.flatMap((row) => row.kinds)).toContain('feedback');
    await w.restore(w.first, preview);
    expect((await w.questions())[0].explanation).not.toEqual(one.explanation);
    await w.restore(second.snapshot.id, await w.preview(second.snapshot.id));
    expect((await w.questions())[0].explanation).toEqual(one.explanation);
    expect((await w.report()).summary.attempts).toBe(6);
  });

  it('B01/B03 keeps a stable identity when only question order changes', async () => {
    const w = await workshop(f);
    await w.study();
    const d = await w.read();
    d.document.lessons[0].questions.reverse();
    const saved = await w.save(d);
    expect(saved.issues.map((i) => i.code)).not.toContain('mastery');
    await w.publish(saved);
    expect((await w.questions()).map((q) => q.id)).toEqual([
      w.q[1].id,
      w.q[0].id,
    ]);
    expect((await w.report()).summary).toMatchObject({
      completed: 1,
      attempts: 4,
      unresolved: 1,
    });
    expect((await w.graph()).nodes[0].quizVersion).toBe(w.node.quizVersion);
  });

  it('R02 recovers a previous private checklist after the new task was saved', async () => {
    const w = await workshop(f),
      url = '/learning/nodes/' + w.node.id + '/check';
    const read = (who = f.alice) =>
      f.api<{ checked: boolean[]; revision: number; reset: boolean }>(
        who,
        'get',
        url,
      );
    const write = async (value: boolean) =>
      f.api(f.alice, 'patch', url, {
        revision: (await read()).revision,
        editRevision: (await w.graph()).nodes[0].editRevision,
        checked: [true, value, value],
        scores: [],
      });
    await write(true);
    const d = await w.read();
    d.document.lessons[0].task += ' (revised)';
    const next = await w.publish(await w.save(d));
    expect((await read()).reset).toBe(true);
    await write(false);
    await w.restore(w.first, await w.preview(w.first));
    expect(await read()).toMatchObject({
      checked: [true, true, true],
      reset: false,
    });
    expect((await read(f.bob)).checked).toEqual([false, false, false]);
    await f.api(f.teacher, 'get', url, undefined, 403);
    await w.restore(next.snapshot.id, await w.preview(next.snapshot.id));
    expect((await read()).checked).toEqual([true, false, false]);
  });

  it('B06 checks the actual restore target before writing a checkpoint', async () => {
    const w = await workshop(f);
    const d = await w.read();
    d.document.lessons[0].title += ' B';
    const b = await w.publish(await w.save(d));
    const next = await w.read();
    next.document.lessons[0].title += ' C';
    await w.publish(await w.save(next));
    const a = await w.preview(w.first);
    const before = await w.graph();
    const history = () =>
      f.api<Entity[]>(f.teacher, 'get', w.tree + '/versions');
    const prior = await history();
    await w.restore(b.snapshot.id, a, 409);
    expect(await history()).toEqual(prior);
    expect((await w.graph()).revision).toBe(before.revision);
    await w.restore(b.snapshot.id, await w.preview(b.snapshot.id));
    expect((await w.graph()).nodes[0].title).toBe(d.document.lessons[0].title);
  });

  it('B06 accepts a pure visit but rejects a restore confirmation after a graded attempt', async () => {
    const w = await workshop(f);
    const original = await w.preview(w.first);
    await f.api(f.alice, 'post', '/learning/nodes/' + w.node.id + '/visit', {});
    const afterVisit = await w.preview(w.first);
    expect(afterVisit.impact.impactToken).toBe(original.impact.impactToken);
    await w.restore(w.first, original);
    const before = await w.preview(w.first);
    const history = () =>
      f.api<Entity[]>(f.teacher, 'get', w.tree + '/versions');
    const snapshots = await history();
    await f.answer(f.alice, w.node, w.q[0], w.correct[0]);
    await w.restore(w.first, before, 409);
    expect(await history()).toEqual(snapshots);
    expect((await w.graph()).revision).toBe(before.impact.revision);
    expect((await w.questions())[0].passed).toBe(true);
    await w.restore(w.first, await w.preview(w.first));
    expect((await w.report()).summary.attempts).toBe(1);
  });
  it('B03 retains an ambiguous v1.3 draft for review without linking it by position', async () => {
    const w = await workshop(f);
    const d = await w.read();
    const [a, b] = d.document.lessons[0].questions;
    delete a.itemKey;
    delete b.itemKey;
    b.correctOptionIndex = (b.correctOptionIndex + 1) % 4;
    b.prompt = a.prompt;
    const saved = await w.save(d);
    expect(saved.issues).toContainEqual({
      key: d.document.lessons[0].key,
      question: 1,
      level: 'warning',
      code: 'identity',
    });
    const copy = await w.read();
    const items = copy.document.lessons[0].questions;
    expect(items[0].itemKey).toBe(copy.live.lessons[0].questions[0].itemKey);
    expect(items[1]).toEqual(b);
    expect(items[1].itemKey).toBeUndefined();
    expect((await w.questions()).map((q) => q.id)).toEqual(
      w.q.map((q) => q.id),
    );
    items[1].itemKey = randomUUID();
    expect((await w.save(copy)).issues.map((i) => i.code)).not.toContain(
      'identity',
    );
  });
  async function classic() {
    const c = await f.course('draft');
    const tree = '/trees/' + c.officialTreeId;
    const empty = await f.api(f.teacher, 'post', tree + '/versions', {
      name: 'Empty draft',
    });
    const add = () =>
      f.api(f.teacher, 'post', tree + '/nodes', { title: randomUUID() });
    const node = await add();
    await f.api(f.teacher, 'patch', '/courses/' + c.id + '/status', {
      status: 'published',
    });
    const graph = () => f.api<Graph>(f.alice, 'get', tree);
    return { c, tree, empty, node, add, graph };
  }
  it('B04 refuses to retire the only active lesson in a published classic course', async () => {
    const { tree, node, graph } = await classic();
    const p = await f.api<{
      revision: number;
      impactToken: string;
      lastPublishedLesson: boolean;
    }>(f.teacher, 'get', tree + '/impact?nodeId=' + node.id);
    expect(p.lastPublishedLesson).toBe(true);
    const history = () => f.api<Entity[]>(f.teacher, 'get', tree + '/versions');
    const before = await history();
    await f.api(
      f.teacher,
      'delete',
      tree +
        '/nodes/' +
        node.id +
        '?revision=' +
        p.revision +
        '&impactToken=' +
        p.impactToken,
      undefined,
      409,
    );
    expect((await graph()).nodes).toHaveLength(1);
    expect(await history()).toEqual(before);
  });
  it('B04 leaves the last lesson of a private fork removable', async () => {
    const { c } = await classic();
    const personal = await f.api(
      f.alice,
      'post',
      '/courses/' + c.id + '/fork',
      {},
    );
    const tree = '/trees/' + personal.id;
    const graph = () => f.api<Graph>(f.alice, 'get', tree);
    const [node] = (await graph()).nodes;
    const p = await f.api<{
      revision: number;
      impactToken: string;
      lastPublishedLesson: boolean;
    }>(f.alice, 'get', tree + '/impact?nodeId=' + node.id);
    expect(p.lastPublishedLesson).toBe(false);
    await f.api(
      f.alice,
      'delete',
      tree +
        '/nodes/' +
        node.id +
        '?revision=' +
        p.revision +
        '&impactToken=' +
        p.impactToken,
    );
    expect((await graph()).nodes).toHaveLength(0);
  });
  it('B04 serializes two simultaneous retirements and allows an empty draft', async () => {
    const { c, tree, node, add, graph } = await classic();
    const second = await add();
    const remove = async (n: Entity) => {
      const p = await f.api<{ revision: number; impactToken: string }>(
        f.teacher,
        'get',
        tree + '/impact?nodeId=' + n.id,
      );
      return () =>
        request(f.app.getHttpServer() as import('node:http').Server)
          .delete(tree + '/nodes/' + n.id)
          .query({ revision: p.revision, impactToken: p.impactToken })
          .set('Authorization', 'Bearer ' + f.teacher.accessToken);
    };
    const tasks = await Promise.all([remove(node), remove(second)]);
    const results = await Promise.all(tasks.map((action) => action()));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const remaining = (await graph()).nodes;
    expect(remaining).toHaveLength(1);
    await f.api(f.teacher, 'patch', '/courses/' + c.id + '/status', {
      status: 'draft',
    });
    await (await remove(remaining[0]))().expect(200);
    expect((await f.api<Graph>(f.teacher, 'get', tree)).nodes).toHaveLength(0);
  });
  it('B04 disallows both preview and restore of an empty active course', async () => {
    const { tree, empty, graph } = await classic();
    const path = tree + '/versions/' + empty.id;
    const old = await graph();
    await f.api(f.teacher, 'get', path + '/preview', undefined, 400);
    await f.api(
      f.teacher,
      'post',
      path + '/restore',
      { expectedRevision: old.revision },
      400,
    );
    expect((await graph()).revision).toBe(old.revision);
  });

  it('B07 returns the same warning on replay and will not revive a discarded batch', async () => {
    const n = await f.add('Generated questions');
    const base = f.questions(n);
    const request = { count: 10, requestId: randomUUID() };
    const generate = (status = 201) =>
      f.api<{ questions: (Entity & { version: number })[]; warning?: string }>(
        f.teacher,
        'post',
        base + '/generate',
        request,
        status,
      );
    const first = await generate();
    expect(first.warning).toContain('10');
    expect((await generate()).warning).toBe(first.warning);
    await f.api(
      f.teacher,
      'delete',
      base + '/draft/' + first.questions[0].version,
    );
    await generate(409);
    expect(await f.api(f.teacher, 'get', base)).toEqual([]);
    request.requestId = randomUUID();
    const fresh = await generate();
    expect(fresh).toMatchObject({
      batchState: 'pending',
      requestedCount: 10,
      actualCount: 3,
    });
    expect(fresh.questions).toHaveLength(3);
    for (const q of fresh.questions)
      await f.api(f.teacher, 'post', base + '/' + q.id + '/approve', {});
    const approved = await generate();
    expect(approved).toMatchObject({
      batchState: 'published',
      requestedCount: 10,
      actualCount: 3,
      warning: first.warning,
    });
    expect(approved.questions.map((q) => q.id)).toEqual(
      fresh.questions.map((q) => q.id),
    );
    expect(approved.questions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ pending: false, status: 'approved' }),
      ]),
    );
  });

  it('R01 retries one submission exactly once, even after a correct answer', async () => {
    const w = await workshop(f);
    const url = f.questions(w.node) + '/answer';
    const request = {
      questionId: w.q[0].id,
      selectedOptionIndex: (w.correct[0] + 1) % 4,
      requestId: randomUUID(),
    };
    const submit = (status = 201) =>
      f.api<{ attemptId: string; isCorrect: boolean }>(
        f.alice,
        'post',
        url,
        request,
        status,
      );
    const [a, b] = await Promise.all([submit(), submit()]);
    expect(a).toEqual(b);
    expect(a.attemptId).toBeTruthy();
    request.requestId = randomUUID();
    expect((await submit()).attemptId).not.toBe(a.attemptId);
    request.selectedOptionIndex = w.correct[0];
    await submit(409);
    request.requestId = randomUUID();
    const passed = await submit();
    expect(passed.isCorrect).toBe(true);
    expect(await submit()).toEqual(passed);
    expect((await w.report()).summary).toMatchObject({
      attempts: 3,
      firstTotal: 1,
      firstCorrect: 0,
    });
  });
  it('R03 distinguishes current roster on the same scoring snapshot after a transfer', async () => {
    const w = await workshop(f);
    const groups = await Promise.all(
      ['AM', 'PM'].map((name) =>
        f.api(f.teacher, 'post', w.course + '/groups', { name }),
      ),
    );
    const assign = (student: string, groupId: string) =>
      f.api(f.teacher, 'patch', w.course + '/students/' + student + '/group', {
        groupId,
      });
    await assign(f.alice.user.userId, groups[0].id);
    await assign(f.bob.user.userId, groups[0].id);
    await w.study();
    const groupsAtSnapshot = () =>
      Promise.all(
        groups.map(
          async (g) =>
            (await w.report('?snapshotId=' + w.first + '&groupId=' + g.id))
              .summary.attempts,
        ),
      );
    const aliases = [f.alice, f.bob].map(
      (u) => w.course + '/students/' + u.user.userId + '/name',
    );
    const data = { name: '同名学员', expected: null };
    await f.api(f.alice, 'patch', aliases[0], data, 403);
    for (const url of aliases) await f.api(f.teacher, 'patch', url, data);
    await f.api(
      f.teacher,
      'patch',
      aliases[0],
      { ...data, name: 'stale' },
      409,
    );
    const before = await w.report('?snapshotId=' + w.first);
    expect(before.students.map((s) => s.displayName)).toEqual([
      '同名学员',
      '同名学员',
    ]);
    expect(new Set(before.students.map((s) => s.code)).size).toBe(2);
    expect(before.questions[0].awaitingIds).toEqual([f.alice.user.userId]);
    expect(await groupsAtSnapshot()).toEqual([4, 0]);
    await assign(f.alice.user.userId, groups[1].id);
    expect(await groupsAtSnapshot()).toEqual([2, 2]);
    const after = await w.report('?snapshotId=' + w.first);
    expect(after.summary.attempts).toBe(4);
    expect(after.students.map((s) => s.code)).toEqual(
      before.students.map((s) => s.code),
    );
    expect(after).toMatchObject({ rosterBasis: 'current' });
  });
  it('R04 even a structurally valid design may exceed the 3 MiB JSON request limit', () => {
    const source = getKit('library-joins').document;
    const document = {
      ...source,
      lessons: Array.from({ length: 120 }, (_, i) => ({
        ...source.lessons[0],
        key: 'unit' + i,
        title: 'Lesson ' + i,
        example: '示'.repeat(9500),
      })),
    };
    expect(documentSchema.safeParse(document).success).toBe(true);
    expect(Buffer.byteLength(JSON.stringify({ document }))).toBeGreaterThan(
      3 * 1024 * 1024,
    );
  });
});
