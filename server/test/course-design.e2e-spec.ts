import { fixture, type Classroom, type Entity, type Graph } from './fixture';
import type { DesignService } from '../src/design/design.service';
import type { CourseDocument } from '../src/design/document';

type Preview = Awaited<ReturnType<DesignService['get']>>;
type CourseRef = { courseId: string; created: boolean };
function stamp(r: Preview) {
  return {
    draftId: r.draftId,
    expectedRevision: r.revision,
    baseRevision: r.liveRevision,
  };
}

describe('Local course design, teaching and learning', () => {
  let f: Classroom;
  beforeAll(async () => {
    f = await fixture();
  }, 20000);
  afterAll(async () => f?.app.close());
  const install = () =>
    f.api<CourseRef>(
      f.teacher,
      'post',
      '/course-kits/python-orders/import',
      {},
    );
  const design = (id: string) => '/courses/' + id + '/design';
  const read = (id: string) => f.api<Preview>(f.teacher, 'get', design(id));
  const save = (
    id: string,
    r: Preview,
    document: CourseDocument,
    status = 200,
  ) =>
    f.api<Preview>(
      f.teacher,
      'patch',
      design(id),
      { ...stamp(r), document },
      status,
    );
  const publish = (id: string, r: Preview, status = 201) =>
    f.api(
      f.teacher,
      'post',
      design(id) + '/publish',
      { ...stamp(r), impactToken: r.impact.impactToken, acceptWarnings: true },
      status,
    );
  const graph = async (id: string, teacher = false) => {
    const user = teacher ? f.teacher : f.alice;
    const c = await f.api<{ officialTreeId: string }>(
      user,
      'get',
      '/courses/' + id,
    );
    return f.api<Graph>(user, 'get', '/trees/' + c.officialTreeId);
  };
  it('installs one private draft even on concurrent import, never seeds a class and keeps the answer key private', async () => {
    const imported = await Promise.all([install(), install()]);
    expect(imported[0].courseId).toBe(imported[1].courseId);
    expect(imported.filter((x) => x.created)).toHaveLength(1);
    const id = imported[0].courseId;
    const r = await read(id);
    expect(r.issues).toEqual([]);
    expect(r.live.lessons).toHaveLength(0);
    expect(
      await f.prisma.courseStudentPermission.count({ where: { courseId: id } }),
    ).toBe(0);
    await f.api(f.alice, 'get', design(id), undefined, 403);
    await f.api(f.alice, 'get', '/course-kits/python-orders', undefined, 403);
    await f.api(f.alice, 'post', '/course-kits/python-orders/import', {}, 403);
    await f.api(f.alice, 'get', '/courses/' + id, undefined, 403);
    const lesson = r.document.lessons.find(
      (l) => l.key === 'orders.group-region',
    )!;
    const demo = {
      syllabus: { ...r.document.syllabus, requiredTopics: [] },
      lessons: [{ ...lesson, requires: [] }],
    };
    const saved = await save(id, r, demo);
    await save(id, r, demo, 409);
    expect((await install()).created).toBe(false);
    expect((await read(id)).document).toEqual(demo);
    await publish(id, saved);
    await publish(id, saved, 409);
    const live = await graph(id);
    expect(live.nodes).toHaveLength(1);
    expect(JSON.stringify(live)).not.toContain('correctOptionIndex');
    expect(JSON.stringify(live)).not.toContain(lesson.questions[0].explanation);
    const node = live.nodes[0];
    const q = await f.api<Entity[]>(f.alice, 'get', f.questions(node));
    expect(q).toHaveLength(2);
    expect(q[0]).not.toHaveProperty('correctOptionIndex');
    expect(q[0]).not.toHaveProperty('choiceFeedback');
    const path = '/learning/nodes/' + node.id;
    const file = await f.api<{ text: string }>(
      f.alice,
      'get',
      path + '/resources/valid-orders.csv',
    );
    expect(file.text.trim().split('\n')).toHaveLength(14);
    await f.api(
      f.alice,
      'get',
      path + '/resources/library.sql',
      undefined,
      404,
    );
    await f.api(f.alice, 'post', path + '/visit', {});
    await f.api(f.alice, 'post', path + '/visit', {});
    expect(
      await f.prisma.lessonDay.count({
        where: { nodeId: node.id, userId: f.alice.user.userId },
      }),
    ).toBe(1);
    const mark = {
      revision: 0,
      editRevision: 0,
      checked: lesson.checks.map(() => true),
      scores: [],
    };
    await f.api(f.alice, 'patch', path + '/check', mark);
    await f.api(f.alice, 'patch', path + '/check', mark, 409);
    expect(await f.api(f.alice, 'get', path + '/check')).toMatchObject({
      checked: mark.checked,
      revision: 1,
    });
    expect(await f.api(f.bob, 'get', path + '/check')).toMatchObject({
      revision: 0,
    });
    await f.api(f.bob, 'patch', path + '/check', mark);
    const passive = await f.api<{ recent: { nodeId: string }[] }>(
      f.bob,
      'get',
      '/learning/overview',
    );
    expect(passive.recent.map((v) => v.nodeId)).not.toContain(node.id);
    expect(
      await f.prisma.learningCompletion.count({ where: { nodeId: node.id } }),
    ).toBe(0);
    await f.api(f.teacher, 'get', path + '/check', undefined, 403);
    const wrong = await f.answer(f.alice, node, q[0], 2);
    expect(wrong).toMatchObject({
      isCorrect: false,
      hint: lesson.questions[0].hint,
    });
    expect(wrong).not.toHaveProperty('explanation');
    expect(await f.answer(f.alice, node, q[0])).toMatchObject({
      isCorrect: true,
      choiceFeedback: lesson.questions[0].feedback,
    });
    expect(await f.answer(f.alice, node, q[1], 2)).toMatchObject({
      nodeStatus: 'mastered',
    });
    await f.api(f.alice, 'post', f.questions(node) + '/practice', {
      questionId: q[0].id,
      selectedOptionIndex: 0,
    });
    const report = await f.api(
      f.teacher,
      'get',
      '/courses/' + id + '/analytics',
    );
    expect(report).toMatchObject({
      summary: { attempts: 3, firstTotal: 2, firstCorrect: 1, completed: 1 },
    });
    expect(JSON.stringify(report)).not.toContain('selfCheck');
  }, 25000);
});
