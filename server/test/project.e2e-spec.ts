import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture, type Account, type Classroom } from './fixture';
import { stamp } from './workshop';
import type { DesignService } from '../src/design/design.service';
import type { ProjectService } from '../src/projects/project.service';
import type { DraftInput } from '../src/projects/brief';

type Design = Awaited<ReturnType<DesignService['get']>>;
type Output<
  K extends 'submit' | 'mine' | 'queue' | 'history' | 'save' | 'review',
> = Awaited<ReturnType<ProjectService[K]>>;
type Published = Awaited<ReturnType<DesignService['publish']>>;
const initial = {
  basis: '剔除冲突和重复记录，按地区统计。',
  validRows: '13',
  regions: [
    { name: 'East', amount: '490.00' },
    { name: 'South', amount: '300' },
    { name: 'West', amount: '290' },
  ],
  explanation: '缺失地区先不计入分组。',
  conclusion: '三个地区合计 1,080 元。',
};
const corrected = {
  ...initial,
  regions: [...initial.regions, { name: 'Unknown', amount: '70' }],
  explanation: '地区缺失的记录保留到 Unknown，不影响总量。',
  conclusion: '分组合计与明细均为 1,150 元。',
};
const revise = () => ({
  scores: [25, 17, 16, 15],
  outcome: 'revise',
  feedback: '请核对地区缺失的 70 元，并说明处理规则。',
  checkedInClass: false,
  requestId: randomUUID(),
});
const approve = () => ({
  ...revise(),
  outcome: 'approved',
  scores: [30, 30, 18, 19],
  feedback: '对账准确。',
  checkedInClass: true,
});

async function project(
  f: Classroom,
  mode: 'ready' | 'paused' | 'locked' = 'ready',
) {
  const { teacher, api, alice, bob } = f;
  const { courseId } = await api<{ courseId: string }>(
    teacher,
    'post',
    '/course-kits/python-orders/import',
    {},
  );
  const base = '/courses/' + courseId,
    studio = base + '/design',
    p = base + '/project';
  const read = () => api<Design>(teacher, 'get', studio);
  const saveDesign = (d: Design) =>
    api<Design>(teacher, 'patch', studio, {
      ...stamp(d),
      document: d.document,
    });
  const publish = (d: Design, status = 201) =>
    api<Published>(
      teacher,
      'post',
      studio + '/publish',
      { ...stamp(d), impactToken: d.impact.impactToken, acceptWarnings: true },
      status,
    );
  const update = async (change: (d: Design) => void) => {
    const d = await read();
    change(d);
    return publish(await saveDesign(d));
  };
  const d = await read();
  const last = d.document.lessons[11];
  expect(last.key).toBe('orders.deliver');
  expect(last.project).toBeUndefined();
  if (mode !== 'paused') last.project = 'sales-brief';
  if (mode !== 'locked') {
    last.requires = [];
    d.document.lessons = [last];
    d.document.syllabus.requiredTopics = [];
  }
  const first = await publish(await saveDesign(d));
  const group = await api(teacher, 'post', base + '/groups', { name: 'Lab' });
  for (const who of [alice, bob]) {
    await api(teacher, 'post', base + '/students', {
      email: who.user.email,
      groupId: group.id,
    });
    await api(
      teacher,
      'patch',
      base + '/students/' + who.user.userId + '/name',
      { name: 'Alex', expected: null },
    );
  }
  const mine = (who: Account = alice) =>
    api<Output<'mine'>>(who, 'get', p + '/mine');
  const { task } = await mine();
  if (!task) throw Error('Missing task');
  const { nodeId, taskKey } = task;
  const save = (
    data: DraftInput['content'] = initial,
    revision = 0,
    status = 200,
    who: Account = alice,
  ) =>
    api<Output<'save'>>(
      who,
      'patch',
      p + '/draft',
      { nodeId, taskKey, content: data, revision },
      status,
    );
  const post = (revision = 1, previousVersion = 0) => ({
    nodeId,
    taskKey,
    revision,
    previousVersion,
    requestId: randomUUID(),
  });
  const submit = (body = post(), status = 201, who: Account = alice) =>
    api<Output<'submit'>>(who, 'post', p + '/submissions', body, status);
  const history = (id: string) =>
    api<Output<'history'>>(teacher, 'get', p + '/submissions/' + id);
  const queue = (params = '') =>
    api<Output<'queue'>>(teacher, 'get', p + '/queue' + params);
  const review = (id: string, body = revise(), status = 201) =>
    api<Output<'review'>>(
      teacher,
      'post',
      p + '/submissions/' + id + '/review',
      body,
      status,
    );
  return {
    base,
    group,
    p,
    first,
    task,
    read,
    update,
    saveDesign,
    publish,
    mine,
    save,
    post,
    submit,
    history,
    queue,
    review,
  };
}

describe('Opt-in Python project', () => {
  let f: Classroom;
  beforeEach(async () => {
    f = await fixture();
  }, 20000);
  afterEach(async () => f?.app.close());

  it('protects a private project draft and submitted work even with no quiz history', async () => {
    const w = await project(f);
    const remove = () => f.api(f.teacher, 'delete', w.base, undefined, 409);
    await w.save();
    await remove();
    expect((await w.mine()).drafts[0]?.content).toEqual(initial);
    const receipt = await w.submit();
    await w.review(receipt.id);
    await w.update((d) => {
      delete d.document.lessons[0].project;
    });
    await remove();
    expect((await w.history(receipt.id)).versions[0].review?.outcome).toBe(
      'revise',
    );
    await f.api(f.teacher, 'patch', w.base + '/status', { status: 'archived' });
    expect((await w.history(receipt.id)).versions[0].totalCents).toBe(108000);
  });
  it('keeps drafts private, freezes v1, returns for revision and accepts v2 without touching grades', async () => {
    const w = await project(f);
    const evidence = () =>
      f.prisma.assessmentAttempt.count({ where: { nodeId: w.task.nodeId } });
    expect(await evidence()).toBe(0);
    await w.save();
    expect((await w.mine()).drafts[0].content).toEqual(initial);
    expect((await w.queue()).items).toHaveLength(0);
    expect((await w.mine(f.bob)).drafts).toHaveLength(0);
    const before = await w.read();
    expect(JSON.stringify(before)).not.toContain(initial.basis);
    const body = w.post();
    const [a, b] = await Promise.all([w.submit(body), w.submit(body)]);
    expect(a).toEqual(b);
    expect(a.version).toBe(1);
    expect((await w.read()).impact.impactToken).not.toBe(
      before.impact.impactToken,
    );
    await w.submit({ ...body, previousVersion: 1 }, 409);
    await w.submit(w.post(), 409);
    const list = await w.queue('?groupId=' + w.group.id + '&status=pending');
    expect(list.items).toHaveLength(1);
    expect(list.items[0].person.displayName).toBe('Alex');
    expect(JSON.stringify(list)).not.toContain(initial.basis);
    await w.save(corrected, 1);
    expect((await w.history(a.id)).versions[0]).toMatchObject({
      totalCents: 108000,
      content: initial,
      review: null,
    });
    expect((await w.mine(f.bob)).versions).toHaveLength(0);
    await w.submit(w.post(2, 1), 409);
    await w.review(a.id, { ...revise(), feedback: '   ' }, 400);
    await w.review(a.id, { ...revise(), scores: [30, 31, 0, 0] }, 400);
    await w.review(a.id, { ...revise(), scores: [30] }, 400);
    await w.review(a.id, { ...approve(), checkedInClass: false }, 400);
    const changes = revise();
    const [r1, r2] = await Promise.all([
      w.review(a.id, changes),
      w.review(a.id, changes),
    ]);
    expect(r1).toEqual(r2);
    expect(r1).toMatchObject({ outcome: 'revise', total: 73 });
    await w.review(a.id, { ...changes, feedback: 'Overwrite' }, 409);
    await w.review(a.id, approve(), 409);
    expect((await w.queue('?status=revise')).items).toHaveLength(1);
    expect((await w.mine()).versions[0].review?.feedback).toBe(
      changes.feedback,
    );
    const second = await w.submit(w.post(2, 1));
    expect(second.version).toBe(2);
    expect((await w.queue('?status=revise')).items).toHaveLength(0);
    const reviews = await w.history(second.id);
    expect(reviews.canReview).toBe(true);
    expect(reviews.versions.map((v) => v.totalCents)).toEqual([115000, 108000]);
    expect((await w.history(a.id)).canReview).toBe(false);
    await w.review(a.id, approve(), 409);
    await w.review(second.id, changes, 409);
    await w.review(second.id, approve());
    const final = await w.mine();
    expect(final.versions[0].review).toMatchObject({
      outcome: 'approved',
      total: 97,
      checkedInClass: true,
    });
    expect(final.versions[1].content).toEqual(initial);
    expect(final.versions[1].review).toEqual(r1);
    expect((await w.queue('?status=approved')).items).toHaveLength(1);
    expect(await w.submit(body)).toEqual(a);
    expect(await evidence()).toBe(0);
    expect(
      await f.prisma.learningCompletion.count({
        where: { nodeId: w.task.nodeId },
      }),
    ).toBe(0);
    expect(
      await f.prisma.lessonStudy.count({ where: { nodeId: w.task.nodeId } }),
    ).toBe(0);
  });

  it('limits submissions to enrolled students and reading to the author and instructor, even with duplicate names', async () => {
    const w = await project(f);
    const other = await f.register('teacher'),
      outside = await f.register('student');
    await f.api(f.teacher, 'get', w.p + '/mine', undefined, 403);
    await f.api(outside, 'get', w.p + '/mine', undefined, 403);
    await f.api(other, 'get', w.p + '/queue', undefined, 403);
    await f.api(f.alice, 'get', w.p + '/queue', undefined, 403);
    await w.save(initial, 0, 403, outside);
    await w.save(initial, 0, 403, f.teacher);
    await w.save();
    const first = await w.submit();
    await w.submit(w.post(), 409, f.bob);
    await w.save(corrected, 0, 200, f.bob);
    const second = await w.submit(w.post(), 201, f.bob);
    const path = w.p + '/submissions/' + first.id;
    for (const who of [other, f.alice, f.bob]) {
      await f.api(who, 'get', path, undefined, 403);
      await f.api(who, 'post', path + '/review', approve(), 403);
    }
    const { items } = await w.queue();
    expect(items.map((r) => r.person.displayName)).toEqual(['Alex', 'Alex']);
    expect(new Set(items.map((r) => r.person.code)).size).toBe(2);
    expect((await w.mine(f.bob)).versions.map((v) => v.id)).toEqual([
      second.id,
    ]);
    await f.api(
      f.teacher,
      'delete',
      w.base + '/students/' + f.alice.user.userId,
    );
    await f.api(f.alice, 'get', w.p + '/mine', undefined, 403);
    await w.review(first.id, approve(), 409);
    expect((await w.queue('?groupId=ungrouped')).items).toHaveLength(1);
    expect((await w.queue('?groupId=' + w.group.id)).items[0].id).toBe(
      second.id,
    );
  });

  it('requires a complete valid brief, a fresh receipt and a single decision under concurrent edits', async () => {
    const w = await project(f);
    const partial = { ...initial, basis: '', validRows: '' };
    await w.save(partial);
    await w.submit(w.post(), 400);
    expect((await w.save(partial)).revision).toBe(1);
    await w.save(initial, 1);
    await w.submit(w.post(), 409);
    await w.save(corrected, 1, 409);
    const sent = await w.submit(w.post(2));
    const path = w.p + '/submissions/' + sent.id + '/review';
    const calls = await Promise.all(
      [approve(), revise()].map((body) =>
        request(f.app.getHttpServer() as import('node:http').Server)
          .post(path)
          .set('Authorization', 'Bearer ' + f.teacher.accessToken)
          .send(body),
      ),
    );
    expect(calls.map((c) => c.status).sort()).toEqual([201, 409]);
    expect((await w.mine()).versions[0].review).toEqual(
      calls.find((c) => c.status === 201)?.body,
    );
  });

  it('binds work to the exact task and rubric, preserves closed and retired work and restores the original task', async () => {
    const w = await project(f);
    await w.save();
    const sent = await w.submit();
    await w.update((d) => {
      d.document.lessons[0].title += ' · new';
    });
    expect((await w.mine()).task?.taskKey).toBe(w.task.taskKey);
    await w.update((d) => {
      d.document.lessons[0].rubric[0].label += ' · changed';
    });
    const changed = await w.mine();
    expect(changed.task?.taskKey).not.toBe(w.task.taskKey);
    expect(changed.drafts[0].taskKey).toBe(w.task.taskKey);
    expect((await w.queue('?edition=previous')).items).toHaveLength(1);
    await w.save(corrected, 1, 409);
    await w.review(sent.id, approve(), 409);
    const next = await w.read();
    next.document.lessons[0].rubric[0].points = 1;
    const invalid = await w.saveDesign(next);
    expect(invalid.issues.some((i) => i.code === 'rubric')).toBe(true);
    await w.publish(invalid, 400);
    const original = structuredClone(w.task.spec.rubric);
    await w.update((d) => {
      delete d.document.lessons[0].project;
      d.document.lessons[0].rubric = original.map(({ label, points }) => ({
        label,
        points,
      }));
    });
    expect((await w.mine()).task).toMatchObject({
      enabled: false,
      taskKey: w.task.taskKey,
    });
    expect((await w.history(sent.id)).versions[0].content).toEqual(initial);
    await w.review(sent.id, approve(), 409);
    await w.save(corrected, 1, 409);
    await w.update((d) => {
      const u = d.document.lessons[0];
      u.key = 'replacement';
      u.questions.forEach((q) => delete q.itemKey);
    });
    expect((await w.mine()).task).toBeNull();
    expect((await w.mine()).drafts[0].content).toEqual(initial);
    const course = await f.api<{ officialTreeId: string }>(
      f.teacher,
      'get',
      w.base,
    );
    const v =
      '/trees/' + course.officialTreeId + '/versions/' + w.first.snapshot.id;
    const { impact } = await f.api<{
      impact: { revision: number; impactToken: string };
    }>(f.teacher, 'get', v + '/preview');
    await f.api(f.teacher, 'post', v + '/restore', {
      expectedRevision: impact.revision,
      impactToken: impact.impactToken,
    });
    expect((await w.mine()).task).toMatchObject({
      enabled: true,
      taskKey: w.task.taskKey,
    });
    expect((await w.history(sent.id)).canReview).toBe(true);
  });

  it('blocks submissions while prerequisites are unmet and does not share projects with personal copies', async () => {
    const w = await project(f, 'locked');
    expect((await w.mine()).locked).toBe(true);
    await w.save(initial, 0, 403);
    const fork = await f.api(f.alice, 'post', w.base + '/fork');
    const personal = await f.api<{ nodes: { id: string; title: string }[] }>(
      f.alice,
      'get',
      '/trees/' + fork.id,
    );
    const node = personal.nodes.find((n) => n.title === w.task.spec.title)!;
    await f.api(
      f.alice,
      'patch',
      w.p + '/draft',
      {
        nodeId: node.id,
        taskKey: w.task.taskKey,
        revision: 0,
        content: initial,
      },
      409,
    );
  });
  it('does not carry submissions or the pilot switch to a copied course', async () => {
    const w = await project(f);
    await w.save();
    await w.submit();
    const { courseId } = await f.api<{ courseId: string }>(
      f.teacher,
      'post',
      w.base + '/copy',
      { title: 'Next cohort' },
    );
    const next = '/courses/' + courseId;
    const copy = await f.api<Design>(f.teacher, 'get', next + '/design');
    expect(copy.document.lessons[0].project).toBeUndefined();
    expect(copy.issues.filter((i) => i.level === 'error')).toHaveLength(0);
    await f.api(f.teacher, 'get', next + '/project/queue', undefined, 404);
    copy.document.lessons[0].project = 'sales-brief';
    const invalid = await f.api<Design>(f.teacher, 'patch', next + '/design', {
      ...stamp(copy),
      document: copy.document,
    });
    expect(invalid.issues).toContainEqual(
      expect.objectContaining({ level: 'error', code: 'project' }),
    );
    await f.api(
      f.teacher,
      'post',
      next + '/design/publish',
      {
        ...stamp(invalid),
        impactToken: invalid.impact.impactToken,
        acceptWarnings: true,
      },
      400,
    );
    expect((await w.queue()).items).toHaveLength(1);
  });
});
