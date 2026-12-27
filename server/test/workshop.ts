import { getKit } from '../src/design/kits';
import type { DesignService } from '../src/design/design.service';
import type { TeachingService } from '../src/teaching/teaching.service';
import type { TreeService } from '../src/tree/tree.service';
import type { Classroom, Course, Entity, Graph } from './fixture';

type State = Awaited<ReturnType<DesignService['get']>>;
type Published = Awaited<ReturnType<DesignService['publish']>>;
type Preview = Awaited<ReturnType<TreeService['previewRestore']>>;
type Report = Awaited<ReturnType<TeachingService['report']>>;
type StudentQuestion = Entity & {
  passed: boolean;
  retry: boolean;
  hint?: string;
  explanation?: string;
};

export const stamp = (s: State) => ({
  draftId: s.draftId,
  expectedRevision: s.revision,
  baseRevision: s.liveRevision,
});

export async function workshop(f: Classroom) {
  const { api, teacher, alice, bob } = f;
  const c = await api<Course>(teacher, 'post', '/courses', {
    title: 'Two-question workshop',
    studio: true,
  });
  const tree = '/trees/' + c.officialTreeId,
    course = '/courses/' + c.id,
    design = course + '/design';
  const graph = () =>
    api<
      Omit<Graph, 'nodes'> & {
        nodes: (Graph['nodes'][number] & { editRevision: number })[];
      }
    >(alice, 'get', tree);
  const read = () => api<State>(teacher, 'get', design);
  const save = (s: State, status = 200) =>
    api<State>(
      teacher,
      'patch',
      design,
      { ...stamp(s), document: s.document },
      status,
    );
  const publish = (s: State, status = 201) =>
    api<Published>(
      teacher,
      'post',
      design + '/publish',
      { ...stamp(s), impactToken: s.impact.impactToken, acceptWarnings: true },
      status,
    );
  const report = (params = '') =>
    api<Report>(teacher, 'get', course + '/analytics' + params);
  const preview = (id: string) =>
    api<Preview>(teacher, 'get', tree + '/versions/' + id + '/preview');
  const restore = (id: string, p: Preview, status = 201) =>
    api<Graph>(
      teacher,
      'post',
      tree + '/versions/' + id + '/restore',
      {
        expectedRevision: p.impact.revision,
        impactToken: p.impact.impactToken,
      },
      status,
    );
  const initial = await read();
  initial.document = structuredClone(getKit('library-joins').document);
  const first = await publish(await save(initial));
  for (const who of [alice, bob])
    await api(teacher, 'post', course + '/students', { email: who.user.email });
  const [node] = (await graph()).nodes;
  const questions = () =>
    api<StudentQuestion[]>(alice, 'get', f.questions(node));
  const q = await questions();
  const correct = initial.document.lessons[0].questions.map(
    (item) => item.correctOptionIndex,
  );
  const study = async () => {
    await f.answer(alice, node, q[0], correct[0]);
    await f.answer(alice, node, q[1], (correct[1] + 1) % 4);
    await f.answer(bob, node, q[0], correct[0]);
    await f.answer(bob, node, q[1], correct[1]);
  };
  return {
    tree,
    course,
    design,
    graph,
    read,
    save,
    publish,
    report,
    preview,
    restore,
    first: first.snapshot.id,
    node,
    questions,
    q,
    correct,
    study,
  };
}
