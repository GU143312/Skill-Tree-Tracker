import { randomUUID } from 'node:crypto';
import { fixture, type Classroom, type Entity, type Item } from './fixture';
import type {
  AssessmentGenerationResult,
  AssessmentQuestion,
} from '../src/assessment/assessment.types';

describe('Assessment editions and individual progress (PostgreSQL)', () => {
  let f: Classroom;
  beforeAll(async () => {
    f = await fixture();
  }, 20000);
  afterAll(async () => {
    await f?.app.close();
  });
  const generate = (n: Item, extra: object = {}) =>
    f.api<AssessmentGenerationResult>(
      f.teacher,
      'post',
      f.questions(n) + '/generate',
      { count: 2, ...extra },
    );
  const approve = (n: Item, q: Entity) =>
    f.api<AssessmentQuestion>(
      f.teacher,
      'post',
      f.questions(n) + '/' + q.id + '/approve',
      {},
    );
  it('generates local drafts with a fallback count, rejects invalid input and hides pending material', async () => {
    const n = await f.add('Basics');
    await f.api(
      f.teacher,
      'post',
      f.questions(n) + '/generate',
      { count: 0 },
      400,
    );
    const set = await generate(n, {
      fallbackCount: 3,
      createdBy: 'untrusted',
      language: 'en',
    });
    expect(set).toMatchObject({ nodeId: n.id, generationMode: 'mock' });
    expect(set.questions).toHaveLength(3);
    expect(set.questions[0]).toMatchObject({
      createdBy: f.teacher.user.userId,
      pending: true,
      status: 'draft',
    });
    await f.answer(f.alice, n, set.questions[0], 0, 400);
    expect(await f.api(f.alice, 'get', f.questions(n))).toEqual([]);
  });
  it('lets the author revise a draft, detects stale approvals and freezes reviewed questions', async () => {
    const n = await f.add('Revision');
    const original = await f.manual(n, 'Original');
    const {
      questions: [first, second],
    } = await generate(n);
    const base = f.questions(n),
      url = base + '/' + first.id;
    const edit = {
      ...f.item,
      prompt: 'Edited prompt',
      hint: 'Read again',
      explanation: 'An example',
      expectedUpdatedAt: first.updatedAt,
    };
    await f.api(f.alice, 'patch', url, edit, 403);
    await f.api(f.teacher, 'patch', url, { ...edit, options: ['A', 'B'] }, 400);
    const updated = await f.api<AssessmentQuestion>(
      f.teacher,
      'patch',
      url,
      edit,
    );
    expect(updated).toMatchObject({
      id: first.id,
      prompt: edit.prompt,
      pending: true,
      status: 'draft',
    });
    expect(updated.updatedAt).not.toEqual(first.updatedAt);
    await f.api(f.teacher, 'patch', url, edit, 409);
    await f.api(
      f.teacher,
      'post',
      url + '/approve',
      { expectedUpdatedAt: first.updatedAt },
      409,
    );
    await f.api(f.teacher, 'post', url + '/approve', {
      expectedUpdatedAt: updated.updatedAt,
    });
    await f.api(
      f.teacher,
      'patch',
      url,
      { ...edit, expectedUpdatedAt: updated.updatedAt },
      409,
    );
    expect(await f.api(f.alice, 'get', base)).toMatchObject([
      { id: original.id },
    ]);
    await approve(n, second);
    const list = await f.api<AssessmentQuestion[]>(f.alice, 'get', base);
    const revised = list.find((q) => q.id === first.id);
    expect(revised?.prompt).toBe(edit.prompt);
    expect(revised).not.toHaveProperty('hint');
    expect(revised).not.toHaveProperty('explanation');
    await f.answer(f.alice, n, first, 2);
    expect(await f.api(f.alice, 'get', base)).toContainEqual(
      expect.objectContaining({ id: first.id, hint: edit.hint, retry: true }),
    );
    expect(await f.api(f.bob, 'get', base)).not.toContainEqual(
      expect.objectContaining({ hint: edit.hint }),
    );
    await f.answer(f.alice, n, first);
    expect(await f.api(f.alice, 'get', base)).toContainEqual(
      expect.objectContaining({
        id: first.id,
        passed: true,
        explanation: edit.explanation,
        retry: false,
      }),
    );
  });
  it('creates approved manual questions with the teacher as author, and previews without recording a grade', async () => {
    const n = await f.add('Preview');
    const q = await f.api<AssessmentQuestion>(
      f.teacher,
      'post',
      f.questions(n) + '/manual',
      { ...f.item, createdBy: 'another' },
    );
    expect(q).toMatchObject({
      status: 'approved',
      correctOptionIndex: 0,
      createdBy: f.teacher.user.userId,
      approvedBy: f.teacher.user.userId,
    });
    expect(await f.answer(f.teacher, n, q)).toMatchObject({
      preview: true,
      isCorrect: true,
    });
    expect(
      await f.prisma.assessmentAttempt.count({ where: { nodeId: n.id } }),
    ).toBe(0);
    const list = await f.api<AssessmentQuestion[]>(
      f.alice,
      'get',
      f.questions(n),
    );
    expect(list[0]).not.toHaveProperty('correctOptionIndex');
  });
  it('keeps two learners independent when the first completes A and unlocks B', async () => {
    const a = await f.add('A'),
      b = await f.add('B');
    await f.edge(a, b);
    const qa = await f.manual(a),
      qb = await f.manual(b);
    const wrong = await f.answer(f.alice, a, qa, 1);
    expect(wrong).not.toHaveProperty('correctOptionIndex');
    expect(wrong).toMatchObject({
      isCorrect: false,
      nextAction: 'retry',
      nodeStatus: 'available',
    });
    const first = await f.answer(f.alice, a, qa);
    expect(first).toMatchObject({
      nextAction: 'unlock',
      nodeStatus: 'mastered',
      unlockedNodeIds: [b.id],
    });
    await f.answer(f.alice, a, qa, 0, 400);
    const bob = (await f.graph(f.bob)).nodes;
    expect(bob.find((n) => n.id === a.id)?.metadata.status).toBe('available');
    expect(bob.find((n) => n.id === b.id)?.metadata.status).toBe('locked');
    await f.answer(f.bob, b, qb, 0, 400);
    const next = await f.api<{ nodeStatus: string }>(
      f.bob,
      'post',
      f.questions(a) + '/answer',
      {
        questionId: qa.id,
        selectedOptionIndex: 0,
        userId: f.alice.user.userId,
      },
    );
    expect(next.nodeStatus).toBe('mastered');
    expect(
      await f.prisma.assessmentAttempt.count({
        where: { nodeId: a.id, userId: f.bob.user.userId },
      }),
    ).toBe(1);
    expect(await f.answer(f.bob, b, qb)).toMatchObject({
      nodeStatus: 'mastered',
    });
  });
  it('changes eligibility when dependencies change, preserving manual locks', async () => {
    const a = await f.add('Root'),
      b = await f.add('Other'),
      c = await f.add('Join');
    const qa = await f.manual(a),
      qc = await f.manual(c);
    await f.edge(a, c);
    const edge = await f.edge(b, c);
    await f.answer(f.alice, c, qc, 0, 400);
    expect((await f.answer(f.alice, a, qa)).unlockedNodeIds).not.toContain(
      c.id,
    );
    await f.api(f.teacher, 'delete', f.base + '/edges/' + edge.id);
    expect((await f.answer(f.alice, c, qc)).nodeStatus).toBe('mastered');
    const locked = await f.add('Teacher lock', true);
    const q = await f.manual(locked);
    const x = await f.edge(a, locked);
    await f.api(f.teacher, 'delete', f.base + '/edges/' + x.id);
    await f.answer(f.alice, locked, q, 0, 400);
    await f.api(f.teacher, 'patch', f.base + '/nodes/' + locked.id, {
      manualLocked: false,
    });
    expect((await f.answer(f.alice, locked, q)).nodeStatus).toBe('mastered');
  });
  it('publishes only after the last approval, allows re-answer, and preserves all historical attempts', async () => {
    const n = await f.add('Versioned');
    const old = await f.manual(n);
    await f.answer(f.alice, n, old);
    const requestId = randomUUID();
    const url = f.questions(n) + '/regenerate';
    const draft = await f.api<AssessmentGenerationResult>(
      f.teacher,
      'post',
      url,
      { count: 2, requestId, keepMastery: false },
    );
    const replay = await f.api<AssessmentGenerationResult>(
      f.teacher,
      'post',
      url,
      { count: 2, requestId },
    );
    expect(replay.questions.map((q) => q.id)).toEqual(
      draft.questions.map((q) => q.id),
    );
    const [q1, q2] = draft.questions;
    const staged = await approve(n, q1);
    expect(staged).toMatchObject({
      status: 'approved',
      pending: true,
      approvedBy: f.teacher.user.userId,
    });
    expect(await f.api(f.bob, 'get', f.questions(n))).toMatchObject([
      { id: old.id },
    ]);
    await f.answer(f.bob, n, q1, 0, 400);
    expect(await approve(n, q2)).toMatchObject({ pending: false });
    await approve(n, q2);
    await f.answer(f.bob, n, old, 0, 400);
    expect(
      (await f.answer(f.alice, n, q1, q1.correctOptionIndex)).nodeStatus,
    ).toBe('available');
    expect(
      (await f.answer(f.alice, n, q2, q2.correctOptionIndex)).nodeStatus,
    ).toBe('mastered');
    expect(
      await f.prisma.assessmentAttempt.count({ where: { nodeId: n.id } }),
    ).toBe(3);
    expect(
      await f.prisma.learningCompletion.count({ where: { nodeId: n.id } }),
    ).toBe(2);
    const history = await f.api<Entity[]>(
      f.teacher,
      'get',
      f.questions(n) + '/history',
    );
    expect(history).toHaveLength(3);
  });
  it('supports discarding a draft and carrying mastery only for students who earned it', async () => {
    const n = await f.add('Retain');
    const old = await f.manual(n);
    await f.answer(f.bob, n, old);
    const abandoned = await generate(n);
    await f.api(
      f.teacher,
      'delete',
      f.questions(n) + '/draft/' + abandoned.questions[0].version,
    );
    await f.api(
      f.teacher,
      'post',
      f.questions(n) + '/' + abandoned.questions[0].id + '/approve',
      {},
      409,
    );
    const draft = await generate(n, { count: 1, keepMastery: true });
    await approve(n, draft.questions[0]);
    expect(
      (await f.graph(f.bob)).nodes.find((x) => x.id === n.id)?.metadata.status,
    ).toBe('mastered');
    expect(
      (await f.graph(f.alice)).nodes.find((x) => x.id === n.id)?.metadata
        .status,
    ).toBe('available');
  });
  it('accepts a manual batch atomically, deduplicates retries, and never grants mastery for a subset', async () => {
    const n = await f.add('Two');
    const url = f.questions(n) + '/manual/batch';
    const batch = {
      requestId: randomUUID(),
      questions: [f.item, { ...f.item, prompt: 'Again' }],
    };
    await f.api(
      f.teacher,
      'post',
      url,
      { ...batch, questions: [f.item, { ...f.item, options: [] }] },
      400,
    );
    expect(
      await f.prisma.assessmentQuestion.count({ where: { nodeId: n.id } }),
    ).toBe(0);
    const [first, repeated] = await Promise.all([
      f.api<Entity[]>(f.teacher, 'post', url, batch),
      f.api<Entity[]>(f.teacher, 'post', url, batch),
    ]);
    expect(first).toEqual(repeated);
    expect(
      await f.prisma.assessmentQuestion.count({ where: { nodeId: n.id } }),
    ).toBe(2);
    expect((await f.answer(f.alice, n, first[0])).nodeStatus).toBe('available');
    await f.answer(f.alice, n, first[0], 1, 400);
    expect((await f.answer(f.alice, n, first[1])).nodeStatus).toBe('mastered');
  });
  it('resumes unfinished reviews on restore but does not re-open an already published draft', async () => {
    await f.add('Course introduction');
    const n = await f.add('Saved review');
    await f.manual(n);
    const draft = await generate(n, { count: 2, keepMastery: true });
    await approve(n, draft.questions[0]);
    const snap = await f.api(f.teacher, 'post', f.base + '/versions', {
      name: 'Work in progress',
    });
    await f.retire(n);
    const restore = async () =>
      f.api(f.teacher, 'post', f.base + '/versions/' + snap.id + '/restore', {
        expectedRevision: (await f.graph()).revision,
        impactToken: (await f.restorePreview(snap)).impactToken,
      });
    await restore();
    const review = await f.api<AssessmentQuestion[]>(
      f.teacher,
      'get',
      f.questions(n),
    );
    expect(review.filter((q) => q.pending)).toHaveLength(2);
    expect(
      review.filter((q) => q.pending && q.status === 'draft'),
    ).toHaveLength(1);
    await approve(n, draft.questions[1]);
    await restore();
    const restored = await f.api<AssessmentQuestion[]>(
      f.teacher,
      'get',
      f.questions(n),
    );
    expect(restored).toHaveLength(1);
    expect(restored[0].pending).toBe(false);
  });
  it('serializes two simultaneous final answers', async () => {
    await f.api(f.teacher, 'post', f.base + '/versions', {
      name: 'Before adding new lesson',
    });
    const n = await f.add('Parallel');
    const questions = await Promise.all([f.manual(n), f.manual(n, 'Two')]);
    const active = await f.api<Entity[]>(f.alice, 'get', f.questions(n));
    expect(active.map((q) => q.id).sort()).toEqual(
      questions.map((q) => q.id).sort(),
    );
    const answers = await Promise.all(
      questions.map((q) => f.answer(f.alice, n, q)),
    );
    expect(answers.map((r) => r.nodeStatus).sort()).toEqual([
      'available',
      'mastered',
    ]);
    expect(
      await f.prisma.learningCompletion.count({ where: { nodeId: n.id } }),
    ).toBe(1);
  });
  it('only allows self-completion on lessons without a current assessment', async () => {
    const n = await f.add('Reading');
    const path = f.base + '/nodes/' + n.id + '/complete';
    await f.api(f.alice, 'post', path, { version: n.quizVersion });
    expect(
      (await f.graph()).nodes.find((x) => x.id === n.id)?.metadata.status,
    ).toBe('mastered');
    const q = await f.manual(n);
    await f.api(f.alice, 'post', path, { version: n.quizVersion + 1 }, 400);
    expect((await f.answer(f.alice, n, q)).nodeStatus).toBe('mastered');
  });
  it('does not allow another course owner to manage the quiz', async () => {
    const other = await f.register('teacher');
    const n = await f.add('Own');
    await f.api(other, 'post', f.questions(n) + '/manual', f.item, 403);
    await f.api(f.bob, 'post', f.questions(n) + '/generate', { count: 1 }, 403);
  });
});
