import { computeMetrics, type Observation, type Member } from './metrics';
const lessons = [{ id: 'x', title: 'Graphs', quizVersion: 2 }];
const item = {
  id: 'new',
  nodeId: 'x',
  prompt: 'Q',
  options: ['A', 'B', 'C', 'D'],
  version: 2,
};
const questions = [item, { ...item, id: 'old', version: 1 }];
const members: Member[] = ['a', 'b', 'c'].map((id, i) => ({
  studentUserId: id,
  displayName: id,
  email: id + '@example.test',
  groupId: i < 2 ? 'team' : null,
  canEditOfficialTree: false,
}));
const at = new Date('2026-01-01');
const observation: Observation = {
  userId: 'a',
  displayName: 'a',
  questionId: 'new',
  nodeId: 'x',
  tries: 3,
  firstChoice: 1,
  firstCorrect: false,
  passed: true,
  lastAt: at,
};
const events = [
  observation,
  { ...observation, userId: 'b', displayName: 'b', tries: 1, passed: false },
  { ...observation, userId: 'c', displayName: 'c', questionId: 'old' },
];
const done = {
  userId: 'a',
  displayName: 'a',
  nodeId: 'x',
  version: 2,
  completedAt: at,
};
describe('Class report', () => {
  it('counts first tries once, counts retries as attempts and excludes previous editions', () => {
    const result = computeMetrics(lessons, questions, members, events, [
      done,
      done,
      { ...done, userId: 'b', version: 1 },
    ]);
    expect(result.summary).toMatchObject({
      learners: 3,
      started: 2,
      completed: 1,
      attempts: 4,
      firstTotal: 2,
      firstCorrect: 0,
      questionCount: 1,
    });
    expect(result.questions[0]).toMatchObject({
      incorrect: 2,
      commonMistake: { option: 'B', count: 2 },
    });
    expect(result.students[1].unresolvedIds).toEqual(['new']);
    expect(result.nodes[0]).toMatchObject({
      started: 2,
      mastered: 1,
      questionCount: 1,
    });
  });
  it('counts corrections only from later graded passes, even with carry and identical names', () => {
    const roster = members.map((m) => ({ ...m, displayName: 'Sam' }));
    const group = (id: string) =>
      computeMetrics(
        lessons,
        questions,
        roster,
        events,
        [{ ...done, userId: 'b', reason: 'carry' }],
        'team',
        undefined,
        id,
      );
    const r = group('math');
    expect(r.students.map((p) => p.displayName)).toEqual(['Sam', 'Sam']);
    expect(new Set(r.students.map((p) => p.code)).size).toBe(2);
    const code = (id: string) =>
      group(id).students.find((p) => p.id === 'b')!.code;
    expect(code('math')).toEqual(code('math'));
    expect(code('math')).not.toEqual(code('science'));
    expect(r.questions[0]).toMatchObject({
      incorrect: 2,
      correctedIds: ['a'],
      awaitingIds: ['b'],
      unresolved: 0,
    });
    expect(r.nodes[0].carried).toBe(1);
  });
  it('supports an empty course and people without assignments without marking anyone complete', () => {
    expect(computeMetrics([], [], members, [], []).summary).toMatchObject({
      learners: 3,
      started: 0,
      completed: 0,
      firstTotal: 0,
    });
    expect(
      computeMetrics(lessons, questions, members, events, [done], 'ungrouped')
        .summary,
    ).toMatchObject({ learners: 1, started: 0, firstTotal: 0 });
  });
  it('keeps official evidence for former members while excluding them from a named class', () => {
    const event = { ...observation, userId: 'd', displayName: 'd' };
    const result = computeMetrics(lessons, questions, members, [event], []);
    expect(result.summary.learners).toBe(4);
    expect(result.students.at(-1)).toMatchObject({
      id: 'd',
      enrolled: false,
      groupId: null,
    });
    expect(
      computeMetrics(lessons, questions, members, [event], [], 'team').summary,
    ).toMatchObject({ learners: 2, started: 0 });
  });
});
