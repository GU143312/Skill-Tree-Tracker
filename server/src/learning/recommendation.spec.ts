import { recommend } from './recommendation';
import type { LearningState } from '../tree/graph-state';

const nodes = ['outside', 'base', 'a', 'b', 'target'].map((id) => ({
  id,
  title: id,
}));
const edges = [
  ['base', 'a'],
  ['base', 'b'],
  ['a', 'target'],
  ['b', 'target'],
].map(([sourceNodeId, targetNodeId]) => ({ sourceNodeId, targetNodeId }));
function advice(
  statuses: Record<string, LearningState['status']>,
  goal = 'target',
) {
  const states = new Map(
    nodes.map((n) => [
      n.id,
      {
        status: statuses[n.id] ?? 'available',
        completedAt: null,
        unmet: [],
        questionCount: 0,
      },
    ]),
  );
  return recommend(
    nodes,
    edges,
    states,
    goal,
    new Map([
      ['outside', 30],
      ['a', 10],
      ['b', 20],
    ]),
  );
}
describe('Personal next lesson', () => {
  it('counts a shared prerequisite once and prefers an eligible branch over unrelated recent work', () => {
    const start = advice({ target: 'locked', a: 'locked', b: 'locked' });
    expect(start.goal?.remaining).toBe(4);
    expect(start.next?.id).toBe('base');
    expect(advice({ target: 'locked', base: 'mastered' }).next?.id).toBe('b');
  });
  it('falls back to available lessons when the path is blocked or the goal is archived', () => {
    expect(
      advice({ target: 'locked', base: 'locked', a: 'locked', b: 'locked' })
        .next?.id,
    ).toBe('outside');
    expect(advice({}, 'archived')).toMatchObject({
      goal: null,
      next: { id: 'outside' },
      path: [],
    });
    expect(
      advice({
        target: 'locked',
        base: 'locked',
        a: 'locked',
        b: 'locked',
        outside: 'mastered',
      }).next,
    ).toBeNull();
  });
  it('does not reopen finished dependencies after an instructor changes the graph', () => {
    const r = advice({ a: 'mastered', b: 'mastered' });
    expect(r.goal?.remaining).toBe(1);
    expect(r.path).not.toContain('base');
    expect(r.next?.id).toBe('target');
    expect(advice({ target: 'mastered' }).goal).toMatchObject({
      remaining: 0,
      reached: true,
    });
  });
});
