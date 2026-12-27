import { randomUUID } from 'node:crypto';
import { fixture, type Classroom, type Entity } from './fixture';
import type { TeachingService } from '../src/teaching/teaching.service';

type Report = Awaited<ReturnType<TeachingService['report']>>;
describe('Classroom management and verifiable reporting', () => {
  let f: Classroom;
  beforeEach(async () => {
    f = await fixture();
  }, 20000);
  afterEach(async () => f?.app.close());
  const path = () => '/courses/' + f.c.id;
  const report = (suffix = '') =>
    f.api<Report>(f.teacher, 'get', path() + '/analytics' + suffix);

  it('enforces closed enrollment in the catalog, graph, quiz, study and fork APIs', async () => {
    const info = {
      title: 'Geometry',
      description: 'Part one',
      audience: 'enrolled',
    };
    const updated = await f.api<{ updatedAt: string }>(
      f.teacher,
      'patch',
      path(),
      info,
    );
    await f.api(
      f.teacher,
      'patch',
      path(),
      { ...info, expectedUpdatedAt: '2000-01-01T00:00:00.000Z' },
      409,
    );
    expect(updated.updatedAt).toBeTruthy();
    const a = await f.add('Intro');
    const q = await f.manual(a);
    const ids = async () =>
      (await f.api<Entity[]>(f.bob, 'get', '/courses')).map((c) => c.id);
    expect(await ids()).not.toContain(f.c.id);
    for (const route of [f.base, f.base + '/version', path(), f.questions(a)])
      await f.api(f.bob, 'get', route, undefined, 403);
    await f.answer(f.bob, a, q, 0, 403);
    await f.api(f.bob, 'post', '/learning/nodes/' + a.id + '/visit', {}, 403);
    await f.api(f.bob, 'post', path() + '/fork', {}, 403);
    await f.api(f.teacher, 'post', path() + '/students', {
      email: f.bob.user.email,
    });
    expect(await ids()).toContain(f.c.id);
    expect((await f.graph(f.bob)).accessMode).toBe('readonly');
    await f.api(
      f.teacher,
      'patch',
      path() + '/students/' + f.bob.user.userId + '/official-edit',
      { canEditOfficialTree: true },
    );
    expect((await f.graph(f.bob)).accessMode).toBe('editable');
    await f.api(f.teacher, 'delete', path() + '/students/' + f.bob.user.userId);
    await f.api(
      f.teacher,
      'patch',
      path() + '/students/' + f.bob.user.userId + '/official-edit',
      { canEditOfficialTree: false },
    );
    await f.api(
      f.teacher,
      'patch',
      path() + '/students/' + f.bob.user.userId + '/official-edit',
      { canEditOfficialTree: true },
      409,
    );
    await f.api(f.bob, 'get', f.base, undefined, 403);
    expect(await ids()).not.toContain(f.c.id);
  });

  it('keeps a roster scoped to the owner and course, and preserves membership on group removal', async () => {
    const other = await f.register('teacher');
    const next = await f.course();
    const url = path() + '/groups';
    const roster = path() + '/students';
    const create = { name: 'Morning', targetDate: '2027-03-01' };
    await f.api(other, 'post', url, create, 403);
    await f.api(other, 'get', path() + '/analytics', undefined, 403);
    await f.api(f.alice, 'get', path() + '/analytics', undefined, 403);
    await f.api(f.alice, 'get', roster, undefined, 403);
    const group = await f.api(f.teacher, 'post', url, create);
    await f.api(f.teacher, 'post', url, { name: 'morning' }, 409);
    await f.api(
      f.teacher,
      'post',
      url,
      { name: 'Other', targetDate: '2027-02-30' },
      400,
    );
    const foreign = await f.api(
      f.teacher,
      'post',
      '/courses/' + next.id + '/groups',
      create,
    );
    const data = { email: f.bob.user.email, groupId: foreign.id };
    await f.api(f.teacher, 'post', roster, data, 404);
    await f.api(
      f.teacher,
      'get',
      path() + '/analytics?groupId=' + foreign.id,
      undefined,
      404,
    );
    await f.api(f.teacher, 'post', roster, { ...data, groupId: group.id });
    await f.api(f.teacher, 'patch', url + '/' + group.id, {
      name: 'Evening',
      targetDate: null,
    });
    expect((await report()).groups[0]).toMatchObject({
      name: 'Evening',
      targetDate: null,
      _count: { members: 1 },
    });
    await f.api(f.teacher, 'delete', url + '/' + group.id);
    const students = await f.api<Entity[]>(f.teacher, 'get', roster);
    expect(students).toHaveLength(1);
    expect(students[0]).toMatchObject({
      studentUserId: f.bob.user.userId,
      groupId: null,
    });
  });

  it('distinguishes absent fields from explicit clears in course and class updates', async () => {
    const c = await f.course('draft');
    const url = '/courses/' + c.id;
    const change = (patch: object) =>
      f.api<{ title: string; description: string | null; updatedAt: string }>(
        f.teacher,
        'patch',
        url,
        patch,
      );
    const updated = await change({
      title: 'Algebra',
      description: 'Term 1',
      audience: 'open',
    });
    const renamed = await change({
      title: 'Algebra II',
      audience: 'enrolled',
      expectedUpdatedAt: updated.updatedAt,
    });
    expect(renamed.description).toBe('Term 1');
    expect(renamed.updatedAt).not.toBe(updated.updatedAt);
    const graph = () =>
      f.api<{ description: string | null }>(
        f.teacher,
        'get',
        '/trees/' + c.officialTreeId,
      );
    expect((await graph()).description).toBe('Term 1');
    const cleared = await change({
      title: 'Algebra II',
      description: '',
      audience: 'enrolled',
    });
    expect(cleared.description).toBeNull();
    expect((await graph()).description).toBeNull();
    const group = await f.api(f.teacher, 'post', url + '/groups', {
      name: 'Tuesday',
      targetDate: '2028-02-29',
    });
    const updateClass = (value: object) =>
      f.api<{ targetDate: string | null }>(
        f.teacher,
        'patch',
        url + '/groups/' + group.id,
        value,
      );
    expect((await updateClass({ name: 'Wednesday' })).targetDate).toBe(
      '2028-02-29T00:00:00.000Z',
    );
    expect(
      (await updateClass({ name: 'Wednesday', targetDate: null })).targetDate,
    ).toBeNull();
  });

  it('treats class names as literal text and rejects duplicate case variants', async () => {
    const c = await f.course('draft');
    const url = '/courses/' + c.id + '/groups';
    await f.api(f.teacher, 'post', url, { name: 'LabA' });
    await f.api(f.teacher, 'post', url, { name: 'Lab_' });
    await f.api(f.teacher, 'post', url, { name: 'Lab%' });
    await f.api(f.teacher, 'post', url, { name: 'lAB_' }, 409);
  });

  it('matches a hand-counted gradebook and filters by current class and saved edition', async () => {
    const absent = await f.register('student');
    await f.api(f.teacher, 'patch', path(), {
      title: 'Graded course',
      audience: 'enrolled',
    });
    await f.api(f.teacher, 'post', path() + '/students', {
      email: f.bob.user.email,
    });
    const a = await f.add('Counted lesson');
    const group = await f.api(f.teacher, 'post', path() + '/groups', {
      name: 'Lab',
    });
    await f.api(f.teacher, 'post', path() + '/students', {
      email: f.alice.user.email,
      groupId: group.id,
    });
    await f.api(f.teacher, 'post', path() + '/students', {
      email: absent.user.email,
    });
    const url = f.questions(a);
    const [q1, q2] = await f.api<Entity[]>(
      f.teacher,
      'post',
      url + '/manual/batch',
      {
        questions: [f.item, { ...f.item, prompt: 'Again' }],
        requestId: randomUUID(),
      },
    );
    await f.answer(f.teacher, a, q1);
    await f.answer(f.alice, a, q1, 1);
    await f.answer(f.alice, a, q1);
    await f.answer(f.alice, a, q2, 2);
    await f.answer(f.bob, a, q1);
    await f.answer(f.bob, a, q2);
    await f.api(f.bob, 'post', url + '/practice', {
      questionId: q1.id,
      selectedOptionIndex: 1,
    });
    await f.api(f.alice, 'patch', '/learning/nodes/' + a.id, {
      note: 'A private lesson note',
      bookmarked: true,
      revision: 0,
    });
    const personal = await f.api(f.bob, 'post', path() + '/fork');
    const branch = '/trees/' + personal.id;
    const plan = await f.api<{ nodes: Entity[] }>(f.bob, 'get', branch);
    await f.api(
      f.bob,
      'post',
      branch + '/nodes/' + plan.nodes[0].id + '/complete',
      { version: 1 },
    );
    const full = await report();
    expect(JSON.stringify(full)).not.toContain('private lesson note');
    expect(full.summary).toMatchObject({
      learners: 3,
      started: 2,
      completed: 1,
      lessonCount: 1,
      questionCount: 2,
      attempts: 5,
      firstTotal: 4,
      firstCorrect: 2,
      passed: 3,
    });
    expect(full.nodes[0]).toMatchObject({ started: 2, mastered: 1 });
    expect(full.questions.find((q) => q.id === q1.id)).toMatchObject({
      incorrect: 1,
      commonMistake: { option: 'B', count: 1 },
    });
    const filter = '?groupId=' + group.id;
    const lab = await report(filter);
    expect(lab.summary).toMatchObject({
      learners: 1,
      started: 1,
      completed: 0,
      attempts: 3,
      firstTotal: 2,
      firstCorrect: 0,
      passed: 1,
    });
    expect(lab.students[0].unresolvedIds).toEqual([q2.id]);
    await f.api(
      f.teacher,
      'patch',
      path() + '/students/' + f.bob.user.userId + '/group',
      { groupId: group.id },
    );
    expect((await report(filter)).summary).toMatchObject({
      learners: 2,
      completed: 1,
    });
    const checkpoint = await f.api(f.teacher, 'post', f.base + '/versions', {
      name: 'Before revision',
    });
    await f.api(f.teacher, 'post', url + '/manual/batch', {
      questions: [f.item],
      requestId: randomUUID(),
      replace: true,
      keepMastery: true,
    });
    const now = await report();
    expect(now.summary).toMatchObject({
      attempts: 0,
      completed: 1,
      firstTotal: 0,
      questionCount: 1,
    });
    const old = await report('?snapshotId=' + checkpoint.id);
    expect(old.summary).toEqual(full.summary);
    await f.api(
      f.teacher,
      'get',
      path() + '/analytics?snapshotId=unknown',
      undefined,
      404,
    );
    await f.api(
      f.teacher,
      'delete',
      path() + '/students/' + f.alice.user.userId,
    );
    await f.api(f.alice, 'get', url, undefined, 403);
    await f.api(f.teacher, 'post', path() + '/students', {
      email: f.alice.user.email,
    });
    expect((await report('?snapshotId=' + checkpoint.id)).summary).toEqual(
      full.summary,
    );
  });
});
