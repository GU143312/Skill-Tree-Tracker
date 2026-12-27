const { randomUUID } = require('node:crypto');

const button = (p, name) =>
  p.getByRole('button', { name, exact: typeof name === 'string' });
async function workshop(
  { request, register, enter },
  kit = 'library-joins',
  prepare = () => {},
) {
  const [teacher, student] = await Promise.all([
    register('teacher'),
    register('student'),
  ]);
  const teach = (path, data, method) => request(path, data, teacher, method);
  const { courseId } = await teach('/course-kits/' + kit + '/import', {});
  const path = '/courses/' + courseId;
  const title = 'Workshop ' + randomUUID().slice(0, 8);
  await teach(path, { title, audience: 'enrolled' }, 'PATCH');
  const enroll = (who) => teach(path + '/students', { email: who.user.email });
  await enroll(student);
  const read = () => teach(path + '/design');
  const stamp = (d) => ({
    draftId: d.draftId,
    expectedRevision: d.revision,
    baseRevision: d.liveRevision,
  });
  const save = (d) =>
    teach(path + '/design', { ...stamp(d), document: d.document }, 'PATCH');
  const publish = (d) =>
    teach(path + '/design/publish', {
      ...stamp(d),
      impactToken: d.impact.impactToken,
      acceptWarnings: true,
    });
  const initial = await read();
  prepare(initial.document.lessons, initial.document);
  const first = await publish(await save(initial));
  const tree = '/trees/' + (await teach(path)).officialTreeId;
  const graph = () => request(tree, undefined, student);
  const { nodes } = await graph();
  const card = (p) => p.locator('[data-course-id="' + courseId + '"]');
  const open = async (which = 0, options = {}, sibling) => {
    const p = await enter(
      student,
      {
        viewport: { width: 1280, height: 880 },
        ...options,
      },
      sibling,
    );
    await p.getByPlaceholder('搜索课程').fill(title);
    await button(card(p), '查看官方树').click();
    await button(p, '节点列表').click();
    await p
      .getByRole('button', { name: nodes[which].title, exact: false })
      .first()
      .click();
    await p.locator('.lesson-material').waitFor();
    return p;
  };
  return {
    teacher,
    student,
    teach,
    enroll,
    title,
    path,
    first,
    initial,
    read,
    save,
    publish,
    tree,
    graph,
    nodes,
    card,
    open,
  };
}
module.exports = { button, workshop };
