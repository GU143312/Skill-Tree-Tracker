import { fixture, type Classroom, type Graph, type Entity } from './fixture';

type Overview = {
  trees: {
    treeId: string;
    completed: number;
    goal: { id: string; remaining: number; reached: boolean } | null;
    next: Entity | null;
    unresolved: number;
  }[];
  mistakes: {
    questionId: string;
    failures: number;
    resolved: boolean;
    locked: boolean;
  }[];
  saved: { nodeId: string; note: string; bookmarked: boolean }[];
  recent: { nodeId: string }[];
};
type Study = {
  viewedAt: string;
  revision: number;
  note: string;
  bookmarked: boolean;
};

describe('Student home, review and private study notes', () => {
  let f: Classroom;
  beforeAll(async () => {
    f = await fixture();
  }, 20000);
  afterAll(async () => f?.app.close());
  const overview = (who = f.alice) =>
    f.api<Overview>(who, 'get', '/learning/overview');

  it('picks unmet prerequisites for a goal and keeps the note and goal private', async () => {
    const unrelated = await f.add('Unrelated');
    const basics = await f.add('Basics');
    const target = await f.add('Project');
    await f.edge(basics, target);
    const notes = '/learning/nodes/' + unrelated.id;
    const goal = '/learning' + f.base + '/goal';
    await f.api(f.alice, 'post', notes + '/visit');
    await f.api(f.alice, 'patch', goal, { nodeId: target.id });
    await f.api(f.alice, 'patch', goal, { nodeId: 'not-in-this-course' }, 400);
    const saved = await f.api<Study>(f.alice, 'patch', notes, {
      note: 'Private reminder',
      bookmarked: true,
      revision: 0,
    });
    expect(saved.revision).toBe(1);
    await f.api(
      f.alice,
      'patch',
      notes,
      { note: 'Stale draft', bookmarked: false, revision: 0 },
      409,
    );
    const current = await f.api<Study>(f.alice, 'post', notes + '/visit');
    expect(current).toMatchObject({
      note: saved.note,
      bookmarked: saved.bookmarked,
      revision: saved.revision,
    });
    expect(Date.parse(current.viewedAt)).toBeGreaterThanOrEqual(
      Date.parse(saved.viewedAt),
    );
    const info = await overview();
    expect(info.saved).toContainEqual(
      expect.objectContaining({
        nodeId: unrelated.id,
        note: 'Private reminder',
        bookmarked: true,
      }),
    );
    expect(info.recent[0].nodeId).toBe(unrelated.id);
    expect(
      info.trees.find((t) => t.treeId === f.c.officialTreeId),
    ).toMatchObject({
      next: { id: basics.id },
      goal: { id: target.id, remaining: 2 },
    });
    const other = await overview(f.bob);
    expect(other.saved).toEqual([]);
    expect(
      other.trees.find((t) => t.treeId === f.c.officialTreeId)?.goal,
    ).toBeNull();
    expect(JSON.stringify(await f.graph(f.teacher))).not.toContain(
      'Private reminder',
    );
    await f.api(f.teacher, 'get', '/learning/overview', undefined, 403);
    await f.api(f.teacher, 'post', notes + '/visit', {}, 403);
    await f.api(f.alice, 'post', f.base + '/nodes/' + basics.id + '/complete', {
      version: 1,
    });
    expect(
      (await overview()).trees.find((t) => t.treeId === f.c.officialTreeId)
        ?.next?.id,
    ).toBe(target.id);
    await f.api(f.alice, 'post', f.base + '/nodes/' + target.id + '/complete', {
      version: 1,
    });
    expect(
      (await overview()).trees.find((t) => t.treeId === f.c.officialTreeId)
        ?.goal?.reached,
    ).toBe(true);
    await f.api(f.alice, 'patch', notes, {
      note: '',
      bookmarked: false,
      revision: 1,
    });
    expect((await overview()).saved).toHaveLength(0);
    await f.api(f.alice, 'patch', goal, { nodeId: null });
  });

  it('shows hints, retries and resolved questions without inflating graded attempts', async () => {
    const n = await f.add('Quiz');
    const url = f.questions(n);
    const q = await f.api(f.teacher, 'post', url + '/manual', {
      ...f.item,
      hint: 'Review the first lesson',
      explanation: 'A is the identity.',
    });
    const before = await f.api<Entity[]>(f.alice, 'get', url);
    expect(before[0]).not.toHaveProperty('explanation');
    expect(before[0]).not.toHaveProperty('correctOptionIndex');
    const practice = () => ({ questionId: q.id, selectedOptionIndex: 0 });
    await f.api(f.alice, 'post', url + '/practice', practice(), 400);
    const wrong = await f.answer(f.alice, n, q, 3);
    expect(wrong).toMatchObject({
      isCorrect: false,
      hint: 'Review the first lesson',
    });
    expect(wrong).not.toHaveProperty('explanation');
    await f.answer(f.alice, n, q, 1);
    const mistakes = await overview();
    expect(mistakes.mistakes).toHaveLength(1);
    expect(mistakes.mistakes[0]).toMatchObject({
      questionId: q.id,
      failures: 2,
      resolved: false,
    });
    expect(
      mistakes.trees.find((t) => t.treeId === f.c.officialTreeId)?.unresolved,
    ).toBe(1);
    expect((await overview(f.bob)).mistakes).toHaveLength(0);
    const correct = await f.answer(f.alice, n, q);
    expect(correct).toMatchObject({
      nodeStatus: 'mastered',
      explanation: 'A is the identity.',
    });
    expect((await overview()).mistakes[0].resolved).toBe(true);
    const extra = await f.api(f.alice, 'post', url + '/practice', practice());
    expect(extra).toMatchObject({
      practice: true,
      isCorrect: true,
      attemptId: null,
    });
    expect(
      await f.prisma.assessmentAttempt.count({ where: { questionId: q.id } }),
    ).toBe(3);
    await f.manual(n, 'Version 2');
    expect((await overview()).mistakes).toEqual([]);
    await f.api(f.alice, 'post', url + '/practice', practice(), 400);
  });

  it('resumes the same recent lesson on the graph and on the dashboard', async () => {
    const active = await f.add('Recently studied in another tab');
    await f.api(f.bob, 'post', '/learning/nodes/' + active.id + '/visit');
    const home = (await overview(f.bob)).trees.find(
      (t) => t.treeId === f.c.officialTreeId,
    );
    expect(home?.next?.id).toBe(active.id);
    expect(await f.graph(f.bob)).toMatchObject({
      guidance: { next: { id: active.id } },
    });
  });

  it('protects goals and saved notes even before the first graded attempt', async () => {
    const c = await f.course();
    const tree = '/trees/' + c.officialTreeId;
    const n = await f.api(f.teacher, 'post', tree + '/nodes', {
      title: 'Protected work',
    });
    const goal = '/learning' + tree + '/goal';
    const remove = () =>
      f.api(f.teacher, 'delete', '/courses/' + c.id, undefined, 409);
    await f.api(f.alice, 'patch', goal, { nodeId: n.id });
    await remove();
    await f.api(f.alice, 'patch', goal, { nodeId: null });
    await f.api(f.alice, 'patch', '/learning/nodes/' + n.id, {
      note: 'My plan',
      bookmarked: false,
      revision: 0,
    });
    await remove();
    await f.api(f.teacher, 'patch', '/courses/' + c.id + '/status', {
      status: 'archived',
    });
    await f.api(f.teacher, 'patch', '/courses/' + c.id + '/status', {
      status: 'published',
    });
    const record = await f.api(
      f.alice,
      'post',
      '/learning/nodes/' + n.id + '/visit',
    );
    expect(record).toMatchObject({ note: 'My plan' });
  });

  it('keeps a personal plan available to its owner when the course closes', async () => {
    const own = await f.api(f.alice, 'post', '/courses/' + f.c.id + '/fork');
    const personal = await f.api<Graph>(f.alice, 'get', '/trees/' + own.id);
    expect(personal.nodes.every((n) => n.metadata.status !== 'mastered')).toBe(
      true,
    );
    await f.api(
      f.bob,
      'post',
      '/learning/nodes/' + personal.nodes[0].id + '/visit',
      {},
      403,
    );
    await f.api(f.teacher, 'patch', '/courses/' + f.c.id + '/status', {
      status: 'archived',
    });
    const info = await overview();
    expect(info.trees.some((t) => t.treeId === f.c.officialTreeId)).toBe(false);
    expect(info.trees.some((t) => t.treeId === own.id)).toBe(true);
    const branch = '/courses/' + f.c.id + '/my-branch';
    expect((await f.api(f.alice, 'get', branch)).id).toBe(own.id);
    await f.api(f.bob, 'get', branch, undefined, 403);
    await f.api(f.alice, 'get', f.base, undefined, 403);
    await f.api(f.alice, 'post', '/courses/' + f.c.id + '/fork', {}, 403);
    await f.api(f.alice, 'get', '/trees/' + own.id);
    await f.api(f.bob, 'get', '/trees/' + own.id, undefined, 403);
  });
});
