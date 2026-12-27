import { fixture, type Classroom, type Graph } from './fixture';
import type { TreeService } from '../src/tree/tree.service';

type Preview = Awaited<ReturnType<TreeService['previewDraft']>>;
type Draft = {
  id: string;
  nodes: { id: string; title: string; description: string }[];
  edges: { sourceId: string; targetId: string }[];
};
describe('Reviewable outline imports', () => {
  let f: Classroom;
  beforeAll(async () => {
    f = await fixture();
  }, 20000);
  afterAll(async () => f?.app.close());
  const generate = () =>
    f.api<Draft>(f.teacher, 'post', '/skill-trees/generate', {
      topic: 'Algebra',
      difficulty: 'beginner',
      durationWeeks: 4,
      targetNodeCount: 4,
      targetEdgeCount: 3,
    });
  it('reviews affected questions, duplicates and changed prerequisites, then uses exactly the proposed weeks', async () => {
    const old = await f.add('Intro');
    const current = await f.add('Practice');
    await f.edge(old, current);
    const question = await f.manual(old, 'Question to archive');
    await f.answer(f.alice, old, question);
    const draft = await generate();
    const nodes = draft.nodes.map((n, i) => ({
      ...n,
      title: ['Intro', 'Branch A', 'Branch B', 'Finish'][i],
    }));
    const edges = [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ].map(([a, b]) => ({ sourceId: nodes[a].id, targetId: nodes[b].id }));
    const proposal = { draftId: draft.id, edits: { nodes, edges } };
    const before = await f.graph();
    const preview = await f.api<Preview>(
      f.teacher,
      'post',
      f.base + '/drafts/preview',
      proposal,
    );
    expect(preview.impact).toMatchObject({
      questions: 1,
      nodes: 2,
      revision: before.revision,
      attempts: 1,
      completions: 1,
    });
    expect(preview.duplicateTitles).toEqual(['Intro']);
    expect(preview.current.find((n) => n.title === 'Intro')?.questions).toEqual(
      [{ prompt: 'Question to archive', pending: false }],
    );
    expect(preview.removedEdges).toEqual([{ from: 'Intro', to: 'Practice' }]);
    expect(preview.schedule.edges).toEqual(edges);
    expect((await f.graph()).revision).toBe(before.revision);
    const data = {
      ...proposal,
      mode: 'replace',
      expectedRevision: preview.impact.revision,
      impactToken: preview.impact.impactToken,
    };
    const actual = await f.api<Graph>(
      f.teacher,
      'post',
      f.base + '/drafts/import',
      data,
    );
    for (const n of preview.schedule.nodes) {
      expect(actual.nodes.find((a) => a.title === n.title)).toMatchObject({
        metadata: { subtitle: 'Week ' + n.week, position: n.position },
      });
    }
    expect(actual.edges).toHaveLength(4);
    expect(
      await f.prisma.assessmentAttempt.count({
        where: { questionId: question.id },
      }),
    ).toBe(1);
    await f.api(f.teacher, 'post', f.base + '/drafts/import', data, 409);
  });
  it('refuses foreign drafts, false IDs and cycles with no impact on the live graph', async () => {
    const before = await f.graph();
    const { id, nodes, edges } = await generate();
    const url = f.base + '/drafts/preview';
    const data = { draftId: id };
    await f.api(f.alice, 'post', url, data, 403);
    const other = await f.register('teacher');
    const foreign = await f.api(other, 'post', '/skill-trees/generate', {
      topic: 'Calculus',
      difficulty: 'advanced',
      durationWeeks: 4,
    });
    await f.api(f.teacher, 'post', url, { draftId: foreign.id }, 403);
    const cycle = {
      nodes,
      edges: [
        ...edges,
        { sourceId: edges[0].targetId, targetId: edges[0].sourceId },
      ],
    };
    for (const edits of [
      cycle,
      { nodes: nodes.slice(1), edges: [] },
      { nodes: [nodes[1], ...nodes.slice(1)], edges: [] },
    ]) {
      await f.api(f.teacher, 'post', url, { ...data, edits }, 400);
      await f.api(
        f.teacher,
        'post',
        f.base + '/drafts/import',
        { ...data, mode: 'replace', expectedRevision: before.revision, edits },
        400,
      );
    }
    expect((await f.graph()).revision).toBe(before.revision);
  });
});
