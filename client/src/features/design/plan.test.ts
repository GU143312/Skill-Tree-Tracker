import { describe, it, expect } from 'vitest';
import {
  blankUnit,
  topicSlots,
  addTopics,
  blankQuiz,
  copyUnit,
  removeUnit,
  moveUnits,
  shiftUnit,
  changedQuiz,
  schedule,
  differences,
  weekGroups,
} from './plan';
import type { CourseDocument } from './types';

function example(): CourseDocument {
  const lessons = ['a', 'b', 'c', 'd'].map((key, i) => ({
    ...blankUnit(i === 0 ? 1 : 2),
    key,
    title: key,
  }));
  lessons[1].requires = ['a'];
  lessons[2].requires = ['a'];
  lessons[3].requires = ['b', 'c'];
  return {
    syllabus: { weeks: 4, weeklyMinutes: 90, memo: '', requiredTopics: [] },
    lessons,
  };
}
describe('Course design schedule', () => {
  it('allocates only missing topics and leaves overflow unscheduled without replacing existing work', () => {
    const plan = example();
    plan.syllabus = {
      weeks: 2,
      weeklyMinutes: 90,
      requiredTopics: ['A', 'C', 'Test', 'test', 'Review', 'Recap'],
      memo: 'Notes never become topics',
    };
    const slots = topicSlots(plan, 30);
    expect(slots.map((s) => [s.topic, s.week])).toEqual([
      ['Test', 1],
      ['Review', 1],
      ['Recap', null],
    ]);
    const next = addTopics(plan, slots, true);
    expect(next.lessons.map((l) => l.title)).toEqual([
      'a',
      'Test',
      'Review',
      'b',
      'c',
      'd',
      'Recap',
    ]);
    expect(next.lessons[2].requires).toEqual([next.lessons[1].key]);
    expect(next.lessons.at(-1)?.requires).toEqual([next.lessons[2].key]);
    expect(topicSlots(next, 30)).toEqual([]);
    expect(plan.lessons).toHaveLength(4);
    expect(addTopics(plan, slots, false).lessons[2].requires).toEqual([]);
  });
  it('keeps a diamond dependency order and previews cascading repairs without mutating input', () => {
    const moved = moveUnits(example(), ['a'], 3);
    const report = schedule(moved);
    expect(report.conflicts).toEqual(new Set(['b', 'c']));
    expect(report.proposal.lessons.map((u) => u.week)).toEqual([3, 3, 3, 3]);
    expect(schedule(report.proposal).conflicts.size).toBe(0);
    expect(moved.lessons.map((u) => u.week)).toEqual([2, 2, 2, 3]);
    expect(weekGroups(report.proposal)[2]).toMatchObject({
      total: 120,
      over: true,
    });
  });
  it('detects same-week ordering and cycles, preserves order for batch moves and unplaced lessons', () => {
    const original = example(),
      swapped = shiftUnit(original, 'd', -1);
    expect(schedule(swapped).conflicts.has('d')).toBe(true);
    expect(shiftUnit(swapped, 'd', 1)).toEqual(original);
    const next = moveUnits(swapped, ['c', 'b'], null);
    expect(
      weekGroups(next)
        .at(-1)!
        .units.map((u) => u.key),
    ).toEqual(['b', 'c']);
    next.lessons.find((l) => l.key === 'a')!.requires = ['d'];
    expect(schedule(next).cycle).toBe(true);
  });
  it('duplicates need review and can be removed without losing other edges', () => {
    const doc = example(),
      unit = doc.lessons[1];
    unit.questions = [{ ...blankQuiz(), reviewed: true }];
    const { doc: copy, duplicate } = copyUnit(doc, unit, 'other');
    expect(duplicate.key).not.toBe(unit.key);
    expect(duplicate.questions[0].reviewed).toBe(false);
    expect(removeUnit(copy, duplicate.key)).toEqual(doc);
    expect(removeUnit(doc, 'b').lessons.at(-1)?.requires).toEqual(['c']);
  });
  it('separates answer changes from feedback and identifies only differing fields', () => {
    const a = example();
    a.lessons[0].questions = [blankQuiz()];
    const b = structuredClone(a);
    b.lessons[0].questions[0].explanation = 'A clearer reason';
    expect(changedQuiz(a.lessons[0], b.lessons[0])).toBe(false);
    expect(differences(a, b)).toEqual([
      {
        label: 'a · Q1',
        field: 'explanation',
        old: '—',
        next: 'A clearer reason',
      },
    ]);
    b.lessons[0].questions[0].correctOptionIndex = 2;
    expect(changedQuiz(a.lessons[0], b.lessons[0])).toBe(true);
  });
});
