import { randomUUID } from 'node:crypto';
import { fixture, type Classroom, type Entity } from './fixture';

type Summary = {
  standalone: { id: string; title: string; quizVersion: number }[];
  versions: { id: string }[];
  students: { id: string; lastAt: string | null; carriedIds: string[] }[];
  questions: { id: string; attempts: number }[];
};
type Overview = {
  recent: { nodeId: string; treeId: string }[];
  saved: Entity[];
};
type Impact = {
  revision: number;
  impactToken: string;
  attempts: number;
  mayHideStudyData: boolean;
};

describe('v1.3 classroom reliability', () => {
  let f: Classroom;
  beforeAll(async () => {
    f = await fixture();
  });
  afterAll(async () => f.app.close());
  const overview = () => f.api<Overview>(f.alice, 'get', '/learning/overview');
  it('exposes old grades without inventing a restorable snapshot when none survived', async () => {
    const a = await f.add('Legacy totals');
    const quiz = await f.manual(a);
    await f.answer(f.bob, a, quiz);
    // Simulate a v1.2 replacement between graph saves.
    await f.prisma.node.update({
      where: { id: a.id },
      data: { quizVersion: 2 },
    });
    const full = await report();
    const old = full.standalone.find((e) => e.title === 'Legacy totals');
    expect(old?.quizVersion).toBe(1);
    const historical = await report(
      '?snapshotId=' + encodeURIComponent(old!.id),
    );
    expect(historical.questions.find((q) => q.id === quiz.id)?.attempts).toBe(
      1,
    );
    const foreign = await f.course();
    await f.api(
      f.teacher,
      'get',
      '/courses/' +
        foreign.id +
        '/analytics?snapshotId=' +
        encodeURIComponent(old!.id),
      undefined,
      404,
    );
  });
  const visit = (n: Entity) =>
    f.api(f.alice, 'post', '/learning/nodes/' + n.id + '/visit', {});
  const report = (suffix = '') =>
    f.api<Summary>(
      f.teacher,
      'get',
      '/courses/' + f.c.id + '/analytics' + suffix,
    );
  const impact = (n: Entity) =>
    f.api<Impact>(f.teacher, 'get', f.base + '/impact?nodeId=' + n.id);
  const retire = (n: Entity, i: Impact, status = 200) =>
    f.api(
      f.teacher,
      'delete',
      f.base +
        '/nodes/' +
        n.id +
        '?revision=' +
        i.revision +
        '&impactToken=' +
        i.impactToken,
      undefined,
      status,
    );
  const replace = (n: Entity, keepMastery = true) =>
    f.api(f.teacher, 'post', f.questions(n) + '/manual/batch', {
      questions: [{ ...f.item, prompt: 'New version' }],
      requestId: randomUUID(),
      keepMastery,
      replace: true,
      expectedVersion: 1,
    });

  it('F01 rejects indistinguishable answers at every authoring entry', async () => {
    const n = await f.add('Unique options');
    const path = f.questions(n);
    const invalid = { ...f.item, options: ['é', ' e\u0301 ', 'C', 'D'] };
    await f.api(f.teacher, 'post', path + '/manual', invalid, 400);
    await f.api(
      f.teacher,
      'post',
      path + '/manual/batch',
      { questions: [f.item, invalid], requestId: randomUUID() },
      400,
    );
    expect(await f.api(f.teacher, 'get', path)).toEqual([]);
    const {
      questions: [draft],
    } = await f.api<{ questions: (Entity & { updatedAt: string })[] }>(
      f.teacher,
      'post',
      path + '/generate',
      { count: 1 },
    );
    await f.api(
      f.teacher,
      'patch',
      path + '/' + draft.id,
      { ...invalid, expectedUpdatedAt: draft.updatedAt },
      400,
    );
    await f.prisma.assessmentQuestion.update({
      where: { id: draft.id },
      data: { options: invalid.options },
    });
    await f.api(f.teacher, 'post', path + '/' + draft.id + '/approve', {}, 400);
  });
  it('F02/F03 preserves genuine activity and captures a quiz added after first publication', async () => {
    const a = await f.add('Grouping'),
      b = await f.add('Charts');
    const quiz = await f.manual(a);
    await f.answer(f.alice, a, quiz);
    const before = await report();
    await visit(b);
    expect((await overview()).recent[0].nodeId).toBe(b.id);
    await replace(a);
    const after = await report();
    const person = (r: Summary) =>
      r.students.find((s) => s.id === f.alice.user.userId)!;
    expect(person(after).lastAt).toEqual(person(before).lastAt);
    expect(person(after).carriedIds).toContain(a.id);
    expect((await overview()).recent[0].nodeId).toBe(b.id);
    const historical = await report('?snapshotId=' + after.versions[0].id);
    expect(historical.questions.find((q) => q.id === quiz.id)?.attempts).toBe(
      1,
    );
    expect(after.questions.some((q) => q.id === quiz.id)).toBe(false);
  });
  it('F04 warns without identifying readers and preserves retired notes for their author', async () => {
    await f.add('Another public lesson');
    const a = await f.add('With a note');
    await f.api(f.alice, 'patch', '/learning/nodes/' + a.id, {
      revision: 0,
      note: 'a private thought',
      bookmarked: true,
    });
    await f.api(
      f.alice,
      'patch',
      '/learning/trees/' + f.c.officialTreeId + '/goal',
      { nodeId: a.id },
    );
    const preview = await impact(a);
    expect(preview.mayHideStudyData).toBe(true);
    expect(JSON.stringify(preview)).not.toContain('private thought');
    expect(JSON.stringify(preview)).not.toContain(f.alice.user.userId);
    await retire(a, preview);
    const archived = (who: Classroom['alice']) =>
      f.api(who, 'get', '/learning/retired');
    expect(await archived(f.alice)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          nodeId: a.id,
          note: 'a private thought',
          bookmarked: true,
          wasGoal: true,
        }),
      ]),
    );
    expect(await archived(f.bob)).toEqual([]);
    await f.api(f.teacher, 'get', '/learning/retired', undefined, 403);
    await f.api(
      f.alice,
      'patch',
      '/learning/trees/' + f.c.officialTreeId + '/goal',
      { nodeId: null },
    );
  });
  it('F05 requires fresh impact before retiring work, but simple browsing remains non-blocking', async () => {
    await f.add('Public replacement');
    const a = await f.add('Stale impact'),
      q = await f.manual(a);
    const first = await impact(a);
    await visit(a);
    expect((await impact(a)).impactToken).toEqual(first.impactToken);
    await f.answer(f.alice, a, q);
    await retire(a, first, 409);
    const latest = await impact(a);
    expect(latest.attempts).toBe(1);
    expect(latest.impactToken).not.toEqual(first.impactToken);
    await retire(a, latest);
  });
  it('F07 produces only distinct local templates and states the shortfall', async () => {
    const n = await f.add('Orders');
    const result = await f.api<{ questions: object[]; warning: string }>(
      f.teacher,
      'post',
      f.questions(n) + '/generate',
      { count: 10 },
    );
    expect(result.questions).toHaveLength(3);
    expect(result.warning).toContain('3');
    expect(result.warning).toContain('10');
  });
  it('F08 keeps the last four items per workspace in either direction', async () => {
    const a = await f.add('Last official');
    await visit(a);
    const own = await f.api(f.alice, 'post', '/courses/' + f.c.id + '/fork');
    for (let i = 0; i < 8; i++)
      await visit(
        await f.api(f.alice, 'post', '/trees/' + own.id + '/nodes', {
          title: 'Personal ' + i,
        }),
      );
    expect((await overview()).recent.some((r) => r.nodeId === a.id)).toBe(true);
    for (let i = 0; i < 8; i++) await visit(await f.add('Official ' + i));
    expect(
      (await overview()).recent.filter((r) => r.treeId === own.id),
    ).toHaveLength(4);
  });
  it('F09 permits the same retry but rejects changed input, policy or operation', async () => {
    const n = await f.add('Retry');
    const url = f.questions(n) + '/manual/batch';
    const data = { requestId: randomUUID(), questions: [f.item] };
    const created = await f.api(f.teacher, 'post', url, data);
    expect(
      await f.api(f.teacher, 'post', url, { ...data, replace: false }),
    ).toEqual(created);
    await f.api(f.teacher, 'post', url, { ...data, replace: true }, 409);
    await f.api(
      f.teacher,
      'post',
      url,
      { ...data, questions: [{ ...f.item, prompt: 'New' }] },
      409,
    );
    await f.api(
      f.teacher,
      'post',
      f.questions(n) + '/generate',
      { requestId: data.requestId },
      409,
    );
  });
  it('F10 respects a later prerequisite or manual lock in ungraded practice', async () => {
    const n = await f.add('Practice');
    const q = await f.manual(n);
    await f.manual(n, 'Another');
    await f.answer(f.alice, n, q);
    const practice = (status: number) =>
      f.api(
        f.alice,
        'post',
        f.questions(n) + '/practice',
        { questionId: q.id, selectedOptionIndex: 0 },
        status,
      );
    const lock = (manualLocked: boolean) =>
      f.api(f.teacher, 'patch', f.base + '/nodes/' + n.id, { manualLocked });
    await lock(true);
    await practice(400);
    await lock(false);
    await practice(201);
    await f.edge(await f.add('Read first'), n);
    await practice(400);
    expect(
      await f.prisma.assessmentAttempt.count({ where: { nodeId: n.id } }),
    ).toBe(1);
  });
});
