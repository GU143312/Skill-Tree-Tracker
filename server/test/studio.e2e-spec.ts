import {
  fixture,
  type Classroom,
  type Entity,
  type Graph,
  type Course,
} from './fixture';
import type { DesignService } from '../src/design/design.service';
import type { CourseDocument } from '../src/design/document';
import type { TreeService } from '../src/tree/tree.service';
import { getKit } from '../src/design/kits';

type State = Awaited<ReturnType<DesignService['get']>>;
type Version = Awaited<ReturnType<DesignService['publish']>>;
type Restore = Awaited<ReturnType<TreeService['previewRestore']>>;
const stamp = (s: State) => ({
  draftId: s.draftId,
  expectedRevision: s.revision,
  baseRevision: s.liveRevision,
});

describe('Studio publication and recovery', () => {
  let f: Classroom;
  beforeAll(async () => {
    f = await fixture();
  }, 20000);
  afterAll(async () => f?.app.close());

  it('validates scheduled edges and week edits through the legacy editor', async () => {
    const add = (week: number, title: string) =>
      f.api<Entity>(f.teacher, 'post', f.base + '/nodes', {
        title,
        metadata: { week, estimatedMinutes: 25, objective: 'Build an example' },
      });
    const a = await add(4, 'Prepare a sample'),
      b = await add(1, 'Use a sample');
    await f.api(
      f.teacher,
      'post',
      f.base + '/edges',
      { sourceNodeId: a.id, targetNodeId: b.id },
      400,
    );
    const change = (id: string, week: number, status: number) =>
      f.api(
        f.teacher,
        'patch',
        f.base + '/nodes/' + id,
        { metadata: { week } },
        status,
      );
    await change(a.id, 0, 400);
    await change(b.id, 5, 200);
    await f.edge(a, b);
    await change(a.id, 6, 400);
    await change(b.id, 3, 400);
    const state = await f.api<State>(
      f.teacher,
      'get',
      '/courses/' + f.c.id + '/design',
    );
    expect(
      state.document.lessons.find((l) => l.title === 'Use a sample'),
    ).toMatchObject({
      week: 5,
      minutes: 25,
      objective: 'Build an example',
      requires: ['legacy.' + a.id],
    });
  });

  it('keeps an oversized classic course available without silently dropping lessons from a design', async () => {
    const c = await f.course('draft');
    const path = '/courses/' + c.id;
    await f.prisma.node.createMany({
      data: Array.from({ length: 151 }, (_, i) => ({
        treeId: c.officialTreeId,
        title: 'Classic ' + (i + 1),
      })),
    });
    const err = await f.api<{ message: string }>(
      f.teacher,
      'get',
      path + '/design',
      undefined,
      400,
    );
    expect(err.message).toContain('150 lessons');
    await f.api(f.teacher, 'patch', path + '/status', { status: 'published' });
    const g = await f.api<Graph>(f.alice, 'get', '/trees/' + c.officialTreeId);
    expect(g.nodes).toHaveLength(151);
    expect(
      await f.prisma.courseDesign.count({ where: { courseId: c.id } }),
    ).toBe(0);
  });

  async function lesson() {
    const c = await f.api<Course>(f.teacher, 'post', '/courses', {
      title: 'Independent workshop',
      studio: true,
    });
    const course = '/courses/' + c.id,
      path = course + '/design',
      tree = '/trees/' + c.officialTreeId;
    const read = () => f.api<State>(f.teacher, 'get', path);
    const save = (s: State, doc: CourseDocument = s.document, status = 200) =>
      f.api<State>(
        f.teacher,
        'patch',
        path,
        { ...stamp(s), document: doc },
        status,
      );
    const publish = (s: State, status = 201) =>
      f.api<Version>(
        f.teacher,
        'post',
        path + '/publish',
        {
          ...stamp(s),
          impactToken: s.impact.impactToken,
          acceptWarnings: true,
        },
        status,
      );
    const graph = () => f.api<Graph>(f.alice, 'get', tree);
    const doc = structuredClone(getKit('library-joins').document);
    const release = await publish(await save(await read(), doc));
    const [node] = (await graph()).nodes;
    const questions = () => f.api<Entity[]>(f.alice, 'get', f.questions(node));
    const q = await questions();
    const progress = '/learning/nodes/' + node.id;
    return {
      c,
      tree,
      course,
      path,
      node,
      q,
      progress,
      graph,
      read,
      save,
      publish,
      release,
      questions,
    };
  }

  it('keeps self-study materials independent and avoids phantom activity or unrelated conflicts', async () => {
    const { node, course, progress, read, save, publish } = await lesson();
    const personal = await f.api<Entity>(f.bob, 'post', course + '/fork', {});
    const copy = await f.api<Graph>(f.bob, 'get', '/trees/' + personal.id);
    expect(copy.nodes[0].metadata).toMatchObject({ lesson: { type: 'self' } });
    expect(await f.api(f.bob, 'get', f.questions(copy.nodes[0]))).toEqual([]);
    const recent = async () =>
      (
        await f.api<{ recent: { nodeId: string }[] }>(
          f.alice,
          'get',
          '/learning/overview',
        )
      ).recent.map((n) => n.nodeId);
    await f.api(f.alice, 'patch', progress, {
      note: 'Saved offline',
      bookmarked: true,
      revision: 0,
    });
    expect(await recent()).not.toContain(node.id);
    const next = await read();
    next.document.syllabus.memo = 'Teacher prep only';
    await publish(await save(next));
    const content = next.document.lessons[0];
    await f.api(f.alice, 'patch', progress + '/check', {
      revision: 0,
      editRevision: 0,
      checked: content.checks.map(() => true),
      scores: content.rubric.map(() => 0),
    });
    expect(await recent()).not.toContain(node.id);
    await f.api(f.alice, 'post', progress + '/visit', {});
    expect((await recent())[0]).toBe(node.id);
  }, 25000);

  it('keeps draft data private and rejects a late overwrite, stale release and direct mutations', async () => {
    const {
      node,
      c,
      tree,
      course,
      path,
      read,
      save,
      publish,
      graph,
      q,
      progress,
    } = await lesson();
    const first = await read();
    expect(first.changes).toEqual([]);
    const doc = structuredClone(first.document);
    doc.lessons[0].description = 'A private rewrite';
    const saved = await save(first, doc);
    await save(first, first.document, 409);
    expect(JSON.stringify(await graph())).not.toContain('A private rewrite');
    await f.api(f.teacher, 'patch', tree + '/nodes/' + node.id, {
      metadata: { position: { x: 123, y: 456 } },
      expectedPositionRevision: 0,
    });
    expect((await read()).liveRevision).toBe(first.liveRevision);
    await f.api(f.teacher, 'post', tree + '/nodes', { title: 'Bypass' }, 409);
    await f.api(
      f.teacher,
      'patch',
      tree + '/nodes/' + node.id,
      { title: 'Bypass' },
      409,
    );
    await f.api(
      f.teacher,
      'post',
      tree + '/edges',
      { sourceNodeId: node.id, targetNodeId: 'x' },
      409,
    );
    await f.api(
      f.teacher,
      'post',
      f.questions(node) + '/manual',
      { ...f.item },
      409,
    );
    await f.api(
      f.teacher,
      'post',
      f.questions(node) + '/generate',
      { count: 1 },
      409,
    );
    await f.api(f.alice, 'get', path, undefined, 403);
    await f.api(
      f.teacher,
      'patch',
      course + '/students/' + f.alice.user.userId + '/official-edit',
      { canEditOfficialTree: true },
    );
    await f.api(
      f.alice,
      'patch',
      tree + '/nodes/' + node.id,
      { title: 'Delegated' },
      409,
    );
    await f.api(f.alice, 'get', path, undefined, 403);
    const latest = await read();
    expect(latest.document).toEqual(saved.document);
    await f.api(f.alice, 'patch', progress, {
      note: 'Private study evidence',
      bookmarked: true,
      revision: 0,
    });
    await publish(latest, 409);
    const reviewed = await read();
    expect(JSON.stringify(reviewed)).not.toContain('Private study evidence');
    await f.answer(f.alice, node, q[0], 1);
    await publish(reviewed, 409);
    await publish(await read());
    const live = (await graph()).nodes[0];
    expect(live).toMatchObject({
      id: node.id,
      metadata: {
        description: 'A private rewrite',
        position: { x: 123, y: 456 },
      },
      quizVersion: node.quizVersion,
    });
    expect(
      await f.prisma.assessmentAttempt.count({ where: { nodeId: node.id } }),
    ).toBe(1);
    const clone = await f.api<{ courseId: string }>(
      f.teacher,
      'post',
      course + '/copy',
      { title: 'Fresh term' },
    );
    const copy = await f.api<State>(
      f.teacher,
      'get',
      '/courses/' + clone.courseId + '/design',
    );
    const source = (await read()).live.lessons;
    const cloned = structuredClone(copy.document.lessons);
    cloned.forEach((l, i) =>
      l.questions.forEach((question, j) => {
        const original = source[i].questions[j].itemKey;
        expect(question.itemKey).toBeTruthy();
        expect(question.itemKey).not.toBe(original);
        question.itemKey = original;
      }),
    );
    expect(cloned).toEqual(source);
    expect(copy.document.syllabus.memo).toBe('');
    expect(copy.live.lessons).toEqual([]);
    expect(copy.impact.attempts).toBe(0);
    expect(
      await f.prisma.courseStudentPermission.count({
        where: { courseId: clone.courseId },
      }),
    ).toBe(0);
    expect(
      await f.prisma.courseGroup.count({ where: { courseId: clone.courseId } }),
    ).toBe(0);
    expect(c.id).not.toBe(clone.courseId);
  }, 25000);

  it('keeps history and private evidence through carry, retake, failed restore and rebase', async () => {
    const {
      release,
      node,
      tree,
      path,
      course,
      progress,
      read,
      save,
      publish,
      graph,
      q,
      questions,
    } = await lesson();
    await f.api(f.alice, 'patch', progress, {
      revision: 0,
      note: 'Journal retained',
      bookmarked: true,
    });
    await f.answer(f.alice, node, q[0], 1);
    await f.answer(f.alice, node, q[1], 3);
    const original = await f.prisma.learningCompletion.findFirstOrThrow({
      where: { nodeId: node.id, version: node.quizVersion },
    });
    let d = await read();
    d.document.lessons[0].questions[0].explanation += ' A clarification.';
    const updated = await save(d);
    expect(updated.issues).toEqual([]);
    expect(updated.changes[0]).toMatchObject({
      kinds: ['feedback'],
      completions: 1,
    });
    await publish(updated);
    expect((await graph()).nodes[0].metadata.status).toBe('mastered');
    expect((await graph()).nodes[0].quizVersion).toBe(node.quizVersion);
    d = await read();
    d.document.lessons[0].questions[0].prompt = 'Explain the number of rows.';
    d = await save(d);
    expect(d.issues.some((i) => i.code === 'mastery')).toBe(true);
    await publish(d, 400);
    d.document.lessons[0].mastery = 'keep';
    await publish(await save(d));
    const carried = await f.prisma.learningCompletion.findFirstOrThrow({
      where: { nodeId: node.id, version: 2 },
    });
    expect(carried).toMatchObject({
      reason: 'carry',
      carriedFrom: original.completedAt,
    });
    d = await read();
    d.document.lessons[0].questions[0].prompt = 'How many unique loan events?';
    d.document.lessons[0].mastery = 'retake';
    await publish(await save(d));
    expect((await graph()).nodes[0]).toMatchObject({
      id: node.id,
      metadata: { status: 'available' },
      quizVersion: 3,
    });
    const [question] = await questions();
    const version = tree + '/versions/' + release.snapshot.id;
    await f.api(f.alice, 'get', version + '/preview', undefined, 403);
    const peek = () => f.api<Restore>(f.teacher, 'get', version + '/preview');
    const restore = (p: Restore, status = 201) =>
      f.api<Graph>(
        f.teacher,
        'post',
        version + '/restore',
        {
          expectedRevision: p.impact.revision,
          impactToken: p.impact.impactToken,
        },
        status,
      );
    const check = await peek();
    const changed = check.changes.find((row) => row.from === 3 && row.to === 1);
    expect(changed?.kinds).toContain('quiz');
    await f.answer(f.alice, node, question, 0);
    await restore(check, 409);
    expect((await graph()).nodes[0].quizVersion).toBe(3);
    const stale = await save(await read());
    await restore(await peek());
    const back = (await graph()).nodes[0];
    expect(back).toMatchObject({
      id: node.id,
      metadata: { status: 'mastered' },
      quizVersion: 1,
    });
    await save(stale, stale.document, 409);
    const mismatch = await read();
    expect(mismatch.liveRevision).not.toBe(mismatch.baseRevision);
    await publish(mismatch, 409);
    const rebased = await f.api<State>(f.teacher, 'patch', path, {
      ...stamp(mismatch),
      document: mismatch.live,
      rebase: true,
    });
    expect(rebased.baseRevision).toBe(rebased.liveRevision);
    await f.api(f.teacher, 'post', path + '/discard', stamp(rebased));
    const report = await f.api(
      f.teacher,
      'get',
      course + '/analytics?snapshotId=' + release.snapshot.id,
    );
    expect(report).toMatchObject({ summary: { attempts: 2, completed: 1 } });
    expect(
      await f.prisma.assessmentAttempt.count({ where: { nodeId: node.id } }),
    ).toBe(3);
    expect(
      await f.prisma.lessonStudy.findFirst({ where: { nodeId: node.id } }),
    ).toMatchObject({ note: 'Journal retained', bookmarked: true });
  }, 25000);

  it('prevents empty, backwards and unreviewed publication while keeping the entire draft', async () => {
    const { course, read, save, publish, graph } = await lesson();
    const old = await graph();
    const doc = structuredClone(getKit('python-orders').document);
    doc.lessons[0].week = 4;
    doc.lessons[0].questions[0].reviewed = false;
    const s = await save(await read(), doc);
    expect(s.issues.map((i) => i.code)).toEqual(
      expect.arrayContaining(['backwards', 'review']),
    );
    await publish(s, 400);
    expect(await graph()).toEqual(old);
    expect((await read()).document).toEqual(doc);
    const blank = await save(s, { ...doc, lessons: [] });
    await publish(blank, 400);
    await f.api(f.teacher, 'patch', course + '/status', { status: 'archived' });
    await f.api(
      f.teacher,
      'patch',
      course + '/status',
      { status: 'published' },
      409,
    );
  }, 20000);
});
