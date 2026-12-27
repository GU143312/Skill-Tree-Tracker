import { describe, it, expect } from 'vitest';
import { archiveHtml } from './archive';
import { cells, missing } from './matrixCells';
import { choiceRows, gradeRows, matrixRows } from './csv';
import type { Person, Report } from './types';

const zh = (label: string) => label;
const metrics = { attempts: 0, passed: 0, firstCorrect: 0, firstTotal: 0 };
const school = (id: string) => ({
  id,
  name: id,
  targetDate: null,
  _count: { members: 0 },
});
function student(id: string, values: Partial<Person>): Person {
  return {
    ...metrics,
    id,
    displayName: id,
    code: 'ST-' + id,
    groupId: 'AM',
    enrolled: true,
    completedIds: [],
    attemptedIds: [],
    allCompletedIds: [],
    selfIds: [],
    carriedIds: [],
    unresolvedIds: [],
    lastAt: null,
    ...values,
  };
}
const report: Report = {
  groupId: null,
  rosterBasis: 'current',
  courseTitle: 'Course',
  courseRevision: 2,
  snapshotId: 'v2',
  week: '2',
  timeZone: 'Asia/Shanghai',
  generatedAt: '2026-01-01T00:00:00Z',
  weeks: [1, 2],
  groups: [school('AM'), school('PM'), school('Evening')],
  versions: [],
  roster: [],
  students: [
    student('one', {
      completedIds: ['b', 'd'],
      carriedIds: ['b'],
      selfIds: ['d'],
      allCompletedIds: ['a', 'b', 'd'],
    }),
    student('two', { attemptedIds: ['b', 'c'] }),
    student('three', { groupId: 'PM' }),
    student('four', { groupId: null, enrolled: false, attemptedIds: ['b'] }),
  ],
  nodes: ['b', 'c', 'd'].map((id) => ({
    ...metrics,
    id,
    key: id,
    title: id,
    week: 2,
    description: '',
    requires: [{ id: 'a', title: 'A' }],
    carried: 0,
    self: 0,
    unresolved: 0,
    quizVersion: 1,
    questionCount: 1,
    started: 0,
    mastered: 0,
  })),
  questions: [
    {
      ...metrics,
      firstTotal: 2,
      attempts: 2,
      id: 'q',
      itemKey: 'q-key',
      nodeId: 'b',
      prompt: 'Check',
      options: ['0', '1', '2', '3'],
      firstChoices: [1, 0, 1, 0],
      correctOptionIndex: 1,
      version: 1,
      target: 'b',
      feedback: [],
      unresolved: 2,
      incorrect: 2,
      correctedIds: [],
      awaitingIds: ['one', 'two'],
      commonMistakes: [
        { index: 0, option: '0', count: 1 },
        { index: 2, option: '2', count: 1 },
      ],
      commonMistake: { option: '0', count: 1 },
    },
  ],
  summary: {
    ...metrics,
    learners: 4,
    started: 3,
    completed: 0,
    courseCompleted: 0,
    unresolved: 2,
    lessonCount: 3,
    questionCount: 1,
  },
};
describe('Teaching charts', () => {
  it('uses the entire class and distinguishes zero, no evidence and an empty cohort', () => {
    const [am, pm, empty, outside] = cells(report, zh);
    expect(am.items.map((c) => c.rate)).toEqual([0.5, 0, 0.5]);
    expect(am.items[0].carried.map((p) => p.id)).toEqual(['one']);
    expect(am.items[2].self.map((p) => p.id)).toEqual(['one']);
    expect(pm.items[0]).toMatchObject({ total: 1, rate: null });
    expect(empty.items[0]).toMatchObject({ total: 0, rate: null });
    expect(outside.items[0]).toMatchObject({ total: 1, rate: 0 });
    expect(missing(report.students[0], report.nodes[0])).toEqual([]);
    expect(missing(report.students[1], report.nodes[0])).toEqual([
      { id: 'a', title: 'A' },
    ]);
  });
  it('keeps the table, matrix, grade and choice exports on one scope', () => {
    const r = {
      ...report,
      groupId: 'AM',
      students: report.students.slice(0, 2),
    };
    const matrix = matrixRows(r, zh),
      choices = choiceRows(r, zh),
      grades = gradeRows(r, zh);
    expect(matrix).toHaveLength(4);
    expect(matrix[1].slice(0, 11)).toEqual([
      'AM',
      'b',
      1,
      2,
      1,
      2,
      1,
      0,
      1,
      0,
      '50%',
    ]);
    expect(matrix[2][10]).toBe('0%');
    expect(matrixRows({ ...report, groupId: 'PM' }, zh)[1][10]).toBe('—');
    expect(grades).toHaveLength(3);
    expect(choices[1]).toContain('q-key');
    expect(choices[1].slice(7, 13)).toEqual([1, 0, 1, 0, 'B', 'A / C']);
    for (const table of [matrix, choices, grades])
      for (const row of table.slice(1)) {
        expect(row.length).toBe(table[0].length);
        expect(row.slice(-4)).toEqual([
          'v2',
          '2',
          'Asia/Shanghai',
          report.generatedAt,
        ]);
      }
  });
  it('freezes class assignments, uses course codes, omits names and escapes text in a static report', () => {
    const privateName = 'same-person-name';
    const reportAtClose: Report = structuredClone(report);
    reportAtClose.courseTitle = 'Class <script>bad</script>';
    reportAtClose.students.forEach((p) => {
      p.displayName = privateName;
    });
    reportAtClose.roster = [
      {
        code: 'ST-one',
        displayName: privateName,
        rosterName: null,
        studentUserId: 'one',
        email: 'private@example.test',
        groupId: 'AM',
        canEditOfficialTree: false,
      },
    ];
    const archived = archiveHtml(reportAtClose, zh);
    reportAtClose.students[0].groupId = 'PM';
    expect(archived).not.toEqual(archiveHtml(reportAtClose, zh));
    expect(archived).toContain('&lt;script&gt;bad');
    expect(archived).not.toMatch(
      /<script>|private@example.test|same-person-name/,
    );
    const dom = new DOMParser().parseFromString(archived, 'text/html');
    expect(dom.querySelector('#cohort tbody th')?.textContent).toBe('ST-one');
    expect(dom.querySelector('#cohort tbody td')?.textContent).toBe('AM');
    expect(dom.querySelectorAll('#cohort tbody tr')).toHaveLength(4);
    expect(dom.querySelector('script,link,img,a,iframe')).toBeNull();
    const grades = gradeRows(reportAtClose, zh);
    expect(grades[1][0]).toBe(grades[2][0]);
    expect(grades[1][15]).not.toBe(grades[2][15]);
    for (const table of [
      grades,
      choiceRows(report, zh),
      matrixRows(report, zh),
    ]) {
      expect(table[1]).toContain('current');
      expect(JSON.stringify(table)).not.toContain('private@example');
    }
  });
  it('leaves the correction rate undefined with zero first misses', () => {
    const row = choiceRows(
      {
        ...report,
        questions: [{ ...report.questions[0], incorrect: 0, awaitingIds: [] }],
      },
      zh,
    );
    expect(row[1][row[0].indexOf('订正率')]).toBe('—');
  });
});
