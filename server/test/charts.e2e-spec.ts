import {
  fixture,
  type Classroom,
  type Entity,
  type Course,
  type Graph,
} from './fixture';
import type { TeachingService } from '../src/teaching/teaching.service';
import type { LearningService } from '../src/learning/learning.service';

type Report = Awaited<ReturnType<TeachingService['report']>>;
type Calendar = Awaited<ReturnType<LearningService['activity']>>;
const days = (treeId: string, length = 7) =>
  '/learning/trees/' + treeId + '/activity?days=' + length;
describe('Class and personal analytics', () => {
  let f: Classroom;
  beforeAll(async () => {
    f = await fixture();
  }, 20000);
  afterAll(async () => f?.app.close());
  it('ranks first tries across the window, keeps visits private and separates personal days', async () => {
    const course = '/courses/' + f.c.id;
    const info = { title: 'Local time', audience: 'open' };
    await f.api(
      f.teacher,
      'patch',
      course,
      { ...info, timeZone: 'Not/A_City' },
      400,
    );
    await f.api(f.teacher, 'patch', course, {
      ...info,
      timeZone: 'Asia/Shanghai',
    });
    const n = await f.add('Temporal evidence');
    const q = await f.manual(n);
    const path = days(f.c.officialTreeId);
    await f.api(f.teacher, 'get', path, undefined, 403);
    await f.api(f.alice, 'get', days(f.c.officialTreeId, 30), undefined, 400);
    expect((await f.api<Calendar>(f.alice, 'get', path)).activeDays).toBe(0);
    await f.answer(f.alice, n, q, 2);
    await f.prisma.assessmentAttempt.updateMany({
      where: { questionId: q.id },
      data: { createdAt: new Date(Date.now() - 10 * 86400000) },
    });
    await f.answer(f.alice, n, q, 0);
    const visit = '/learning/nodes/' + n.id + '/visit';
    await f.api(f.alice, 'post', visit, {});
    await f.api(f.alice, 'post', visit, {});
    await f.api(f.alice, 'post', f.questions(n) + '/practice', {
      questionId: q.id,
      selectedOptionIndex: 1,
    });
    const week = await f.api<Calendar>(f.alice, 'get', path);
    expect(week.days).toHaveLength(7);
    expect(week.days.at(-1)).toMatchObject({
      submissions: 1,
      firstTotal: 0,
      firstCorrect: 0,
      today: true,
      active: true,
    });
    expect(week.days.at(-1)?.visits).toHaveLength(1);
    expect(week.activeDays).toBe(1);
    const month = await f.api<Calendar>(
      f.alice,
      'get',
      days(f.c.officialTreeId, 28),
    );
    expect(month.days).toHaveLength(28);
    expect(month.activeDays).toBe(2);
    expect(month.days.flatMap((d) => d.attempts).map((a) => a.first)).toEqual([
      true,
      false,
    ]);
    expect((await f.api<Calendar>(f.bob, 'get', path)).activeDays).toBe(0);
    const personal = await f.api<Entity>(f.alice, 'post', course + '/fork', {});
    const tree = await f.api<Graph>(f.alice, 'get', '/trees/' + personal.id);
    const personalPath = days(personal.id);
    await f.api(f.bob, 'get', personalPath, undefined, 403);
    await f.api(f.teacher, 'get', personalPath, undefined, 403);
    await f.api(
      f.alice,
      'post',
      '/trees/' + personal.id + '/nodes/' + tree.nodes[0].id + '/complete',
      { version: tree.nodes[0].quizVersion },
    );
    const copy = await f.api<Calendar>(f.alice, 'get', personalPath);
    expect(copy.activeDays).toBe(1);
    expect(copy.days.at(-1)?.self).toHaveLength(1);
    expect(copy.days.at(-1)?.submissions).toBe(0);
    expect(
      (await f.api<Calendar>(f.alice, 'get', path)).days.at(-1)?.self,
    ).toHaveLength(0);
    await f.api(f.teacher, 'patch', course, {
      ...info,
      timeZone: 'America/New_York',
    });
    expect((await f.api<Calendar>(f.alice, 'get', path)).timeZone).toBe(
      'America/New_York',
    );
    await f.api(f.teacher, 'patch', course + '/status', { status: 'archived' });
    await f.api(f.alice, 'get', path, undefined, 403);
    await f.api(f.alice, 'get', personalPath);
  }, 25000);
  it('keeps version, class and week filters aligned, including ties, zero evidence, retries and ungrouped students', async () => {
    const { courseId } = await f.api<{ courseId: string }>(
      f.teacher,
      'post',
      '/course-kits/python-orders/import',
      {},
    );
    const path = '/courses/' + courseId;
    const analytics = (v = '') =>
      f.api<Report>(f.teacher, 'get', path + '/analytics' + v);
    const saved = await f.api<{
      draftId: string;
      liveRevision: number;
      revision: number;
      impact: { impactToken: string };
    }>(f.teacher, 'get', path + '/design');
    const { snapshot } = await f.api<{ snapshot: Entity }>(
      f.teacher,
      'post',
      path + '/design/publish',
      {
        draftId: saved.draftId,
        expectedRevision: saved.revision,
        baseRevision: saved.liveRevision,
        impactToken: saved.impact.impactToken,
      },
    );
    const c = await f.api<Course>(f.teacher, 'get', path);
    const tree = await f.api<Graph>(
      f.alice,
      'get',
      '/trees/' + c.officialTreeId,
    );
    expect(tree.nodes.map((l) => l.title.slice(0, 2))).toEqual(
      Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')),
    );
    const [lesson] = tree.nodes;
    const q = await f.api<Entity[]>(f.alice, 'get', f.questions(lesson));
    const a = await f.api<Entity>(f.teacher, 'post', path + '/groups', {
      name: 'AM',
    });
    const b = await f.api<Entity>(f.teacher, 'post', path + '/groups', {
      name: 'PM',
    });
    await f.api(f.teacher, 'post', path + '/students', {
      groupId: a.id,
      email: f.alice.user.email,
    });
    await f.api(f.teacher, 'post', path + '/students', {
      groupId: b.id,
      email: f.bob.user.email,
    });
    expect((await analytics()).summary).toMatchObject({
      learners: 2,
      started: 0,
      completed: 0,
    });
    await f.answer(f.alice, lesson, q[0], 0);
    await f.answer(f.bob, lesson, q[0], 2);
    await f.answer(f.alice, lesson, q[1], 0);
    const initial = await analytics();
    expect(initial.nodes[0]).toMatchObject({
      started: 2,
      mastered: 0,
      unresolved: 2,
    });
    expect(initial.questions[0]).toMatchObject({
      incorrect: 2,
      unresolved: 2,
      firstChoices: [1, 0, 1, 0],
    });
    expect(initial.questions[0].commonMistakes.map((v) => v.index)).toEqual([
      0, 2,
    ]);
    expect(initial.questions[0].feedback).toHaveLength(4);
    expect(initial.summary.unresolved).toBe(3);
    await f.answer(f.alice, lesson, q[0], 1);
    await f.answer(f.alice, lesson, q[1], 3);
    const fixed = await analytics(
      '?week=1&groupId=' + a.id + '&snapshotId=' + snapshot.id,
    );
    expect(fixed.summary).toMatchObject({
      learners: 1,
      attempts: 4,
      firstTotal: 2,
      firstCorrect: 0,
      completed: 0,
      lessonCount: 3,
      unresolved: 0,
    });
    expect(fixed.students[0].completedIds).toEqual([lesson.id]);
    expect(fixed.nodes[1].requires?.[0].id).toEqual(lesson.id);
    const other = await analytics('?groupId=' + b.id);
    expect(other.summary).toMatchObject({
      learners: 1,
      unresolved: 1,
      attempts: 1,
    });
    await f.api(f.teacher, 'delete', path + '/students/' + f.bob.user.userId);
    expect(
      (await analytics('?week=4&groupId=ungrouped')).summary,
    ).toMatchObject({ learners: 1, started: 0, attempts: 0, firstTotal: 0 });
    expect((await analytics('?groupId=' + b.id)).summary.learners).toBe(0);
    expect(
      (await analytics('?week=1&groupId=ungrouped')).summary.attempts,
    ).toBe(1);
    await f.api(f.teacher, 'get', path + '/analytics?week=0', undefined, 400);
    await f.api(f.teacher, 'get', path + '/analytics?week=52', undefined, 404);
    await f.api(f.bob, 'get', path + '/analytics?week=1', undefined, 403);
  }, 25000);
});
