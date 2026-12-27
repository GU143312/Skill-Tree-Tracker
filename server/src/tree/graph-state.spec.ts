import { learningStates } from './graph-state';
import { layoutDraft } from './layout';

const node = (id: string, passed = false) => ({
  id,
  quizVersion: 1,
  manualLocked: false,
  completions: passed ? [{ version: 1, completedAt: new Date() }] : [],
  assessmentQuestions: [],
});
const edges = [
  { sourceNodeId: 'a', targetNodeId: 'c' },
  { sourceNodeId: 'b', targetNodeId: 'c' },
];
describe('Learning path invariants', () => {
  it('requires both prerequisites and re-evaluates after a graph edit', () => {
    const nodes = [node('a', true), node('b'), node('c')];
    expect(learningStates(nodes, edges).get('c')).toMatchObject({
      status: 'locked',
      unmet: ['b'],
    });
    expect(learningStates(nodes, edges.slice(0, 1)).get('c')?.status).toBe(
      'available',
    );
    expect(
      learningStates([node('a', true), node('b', true), node('c')], edges).get(
        'c',
      )?.status,
    ).toBe('available');
  });
  it('does not mistake old grades or a teacher lock for current progress', () => {
    const nodes = [
      { ...node('a', true), quizVersion: 2 },
      { ...node('b'), manualLocked: true },
    ];
    const states = learningStates(nodes, []);
    expect(states.get('a')?.status).toBe('available');
    expect(states.get('b')?.status).toBe('locked');
  });
  it('schedules shortcuts after the full prerequisite chain, and offsets append', () => {
    const ids = Array.from('ABCDEFGHI');
    const draft = {
      durationWeeks: 9,
      nodes: ids.map((id) => ({ id, title: id, description: id })),
      edges: [
        ...ids.slice(1).map((id, i) => ({ sourceId: ids[i], targetId: id })),
        { sourceId: 'A', targetId: 'D' },
      ],
    };
    const first = layoutDraft(draft);
    for (const e of first.edges) {
      expect(
        first.nodes.find((n) => n.id === e.sourceId)!.week,
      ).toBeLessThanOrEqual(first.nodes.find((n) => n.id === e.targetId)!.week);
    }
    const second = layoutDraft(
      draft,
      first.nodes.map((n) => ({ metadata: { position: n.position } })),
    );
    expect(
      new Set(
        [...first.nodes, ...second.nodes].map((n) =>
          JSON.stringify(n.position),
        ),
      ).size,
    ).toBe(18);
    expect(() =>
      layoutDraft({
        ...draft,
        edges: [...draft.edges, { sourceId: 'I', targetId: 'A' }],
      }),
    ).toThrow(/cycle/);
  });
});
