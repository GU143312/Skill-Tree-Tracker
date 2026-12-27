import {
  fixture,
  type Classroom,
  type Item,
  type Entity,
  type Graph,
} from './fixture';

describe('Graph lifecycle and retained evidence (PostgreSQL)', () => {
  let f: Classroom;
  beforeAll(async () => {
    f = await fixture();
  }, 20000);
  afterAll(async () => {
    await f?.app.close();
  });
  it('publishes and archives a private draft across list, detail and graph', async () => {
    const course = await f.course('draft');
    const path = '/courses/' + course.id;
    const tree = '/trees/' + course.officialTreeId;
    const ids = async () =>
      (await f.api<Entity[]>(f.bob, 'get', '/courses')).map((c) => c.id);
    expect(await ids()).not.toContain(course.id);
    await f.api(f.bob, 'get', path, undefined, 403);
    await f.api(f.bob, 'get', tree, undefined, 403);
    await f.api(
      f.teacher,
      'patch',
      path + '/status',
      { status: 'published' },
      400,
    );
    await f.api(f.teacher, 'post', tree + '/nodes', {
      title: 'Self-guided introduction',
    });
    await f.api(f.teacher, 'patch', path + '/status', { status: 'published' });
    expect(await ids()).toContain(course.id);
    await f.api(f.bob, 'get', tree);
    await f.api(f.teacher, 'patch', path + '/status', { status: 'archived' });
    expect(await ids()).not.toContain(course.id);
    await f.api(f.bob, 'get', tree, undefined, 403);
    await f.api(f.teacher, 'get', tree);
  });
  it('isolates position updates and content edits, including explicit clears and stale revisions', async () => {
    const n = await f.add('Start');
    const path = f.base + '/nodes/' + n.id;
    const edit = await f.api<Item>(f.teacher, 'patch', path, {
      title: 'Revised',
      metadata: { description: '', subtitle: null },
      expectedEditRevision: 0,
    });
    expect(edit.metadata).toMatchObject({
      label: 'Revised',
      description: '',
      subtitle: '',
    });
    await f.api(
      f.teacher,
      'patch',
      path,
      {
        title: 'Stale title from an old drag',
        metadata: { position: { x: 80, y: 90 }, description: 'Stale' },
      },
      409,
    );
    const moved = await f.api<Item>(f.teacher, 'patch', path, {
      metadata: { position: { x: 42, y: 70 } },
      expectedPositionRevision: 0,
    });
    expect(moved).toMatchObject({
      title: 'Revised',
      metadata: { position: { x: 42, y: 70 }, description: '', subtitle: '' },
    });
    await f.api(
      f.teacher,
      'patch',
      path,
      { title: 'Stale', expectedEditRevision: 0 },
      409,
    );
    await f.api(
      f.teacher,
      'patch',
      path,
      { metadata: { position: { x: 11, y: 7 } }, expectedPositionRevision: 0 },
      409,
    );
    expect((await f.graph()).nodes.find((a) => a.id === n.id)).toMatchObject({
      title: 'Revised',
      metadata: { position: { x: 42, y: 70 } },
    });
  });
  it('saves, appends, replaces and restores without deleting attempts or copying mastery', async () => {
    const n = await f.add('Archive me');
    const q = await f.manual(n);
    await f.answer(f.alice, n, q);
    const next = await f.add('Needs archive');
    await f.edge(n, next);
    const before = await f.graph();
    const version = await f.api(f.teacher, 'post', f.base + '/versions', {
      name: 'Day one',
    });
    const draft = await f.api(f.teacher, 'post', '/skill-trees/generate', {
      topic: 'Basics',
      difficulty: 'beginner',
      durationWeeks: 9,
      targetNodeCount: 9,
      targetEdgeCount: 9,
    });
    const url = f.base + '/drafts/import';
    await f.api(
      f.teacher,
      'post',
      url,
      { draftId: draft.id, mode: 'replace', expectedRevision: before.revision },
      409,
    );
    await f.api(f.teacher, 'post', url, { draftId: draft.id, mode: 'append' });
    const appended = await f.api<Graph>(f.teacher, 'post', url, {
      draftId: draft.id,
      mode: 'append',
    });
    const coordinates = appended.nodes
      .filter((i) => i.metadata.position)
      .map((i) => JSON.stringify(i.metadata.position));
    expect(new Set(coordinates).size).toBe(coordinates.length);
    const impact = await f.api(
      f.teacher,
      'get',
      f.base + '/impact?nodeId=' + n.id,
    );
    expect(impact).toMatchObject({
      nodes: 1,
      questions: 1,
      attempts: 1,
      completions: 1,
    });
    await f.api(
      f.teacher,
      'post',
      url,
      { draftId: draft.id, mode: 'replace' },
      400,
    );
    const replaced = await f.api<Graph>(f.teacher, 'post', url, {
      draftId: draft.id,
      mode: 'replace',
      expectedRevision: appended.revision,
      impactToken: (await f.preview()).impactToken,
    });
    expect(replaced.nodes).toHaveLength(9);
    expect(replaced.nodes.map((i) => i.id)).not.toContain(n.id);
    expect(
      await f.prisma.assessmentAttempt.count({ where: { nodeId: n.id } }),
    ).toBe(1);
    await f.answer(f.bob, n, q, 0, 404);
    await f.api(
      f.teacher,
      'post',
      f.base + '/versions/' + version.id + '/restore',
      {
        expectedRevision: replaced.revision,
        impactToken: (await f.restorePreview(version)).impactToken,
      },
    );
    const restored = await f.graph();
    expect(restored.nodes.find((a) => a.id === n.id)?.metadata.status).toBe(
      'mastered',
    );
    expect(
      (await f.graph(f.bob)).nodes.find((a) => a.id === next.id)?.metadata
        .status,
    ).toBe('locked');
    expect(restored.edges).toHaveLength(before.edges.length);
    await f.retire(n);
    expect((await f.graph()).nodes.map((a) => a.id)).not.toContain(n.id);
    expect(
      await f.prisma.assessmentAttempt.count({ where: { nodeId: n.id } }),
    ).toBe(1);
    await f.api(f.teacher, 'delete', '/courses/' + f.c.id, undefined, 409);
  });
  it('serializes repeated fork requests and starts a personal plan without shared grades', async () => {
    const n = await f.add('Fresh');
    const q = await f.manual(n);
    await f.answer(f.bob, n, q);
    const url = '/courses/' + f.c.id + '/fork';
    const [a, b] = await Promise.all([
      f.api(f.bob, 'post', url),
      f.api(f.bob, 'post', url),
    ]);
    expect(a.id).toBe(b.id);
    const copy = await f.api<Graph>(f.bob, 'get', '/trees/' + a.id);
    expect(copy.nodes.find((x) => x.title === 'Fresh')).toMatchObject({
      metadata: { status: 'available' },
      questionCount: 0,
    });
    await f.api(f.alice, 'get', '/trees/' + a.id, undefined, 403);
  });
  it('reports disabled collaboration honestly in this process', async () => {
    const status = await f.api(f.alice, 'get', '/collab');
    expect(status).toMatchObject({ status: 'disabled', enabled: false });
  });
});
