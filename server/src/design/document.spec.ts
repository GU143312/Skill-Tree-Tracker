import { getKit, listKits } from './kits';
import { guessWeek } from './live';
import { inspect, type CourseDocument } from './document';
const original = getKit('python-orders').document;
const change = (mutate: (d: CourseDocument) => void) => {
  const d = structuredClone(original);
  mutate(d);
  return inspect(d, original);
};
describe('Local kit invariants', () => {
  it('ships an ordered 4 x 90 min project plus an independent SQL lesson', () => {
    expect(listKits()).toMatchObject([
      {
        key: 'python-orders',
        lessons: 12,
        questions: 24,
        minutes: 360,
        version: '1.3.0',
      },
      { key: 'library-joins', lessons: 1, questions: 2 },
    ]);
    expect(inspect(original, undefined, true)).toEqual([]);
    for (const week of [1, 2, 3, 4]) {
      const units = original.lessons.filter((l) => l.week === week);
      expect(units).toHaveLength(3);
      expect(units.reduce((t, l) => t + l.minutes, 0)).toBe(90);
    }
    expect(original.lessons.at(-1)?.rubric.map((r) => r.points)).toEqual([
      30, 30, 20, 20,
    ]);
    const seen = new Set<string>();
    for (const item of original.lessons) {
      expect(item.requires.every((k) => seen.has(k))).toBe(true);
      expect(item.questions).toHaveLength(2);
      seen.add(item.key);
    }
  });
  const blockers: [string, (d: CourseDocument) => void][] = [
    [
      'empty',
      (d) => {
        d.lessons = [];
      },
    ],
    [
      'key',
      (d) => {
        d.lessons[1].key = d.lessons[0].key;
      },
    ],
    [
      'dependency',
      (d) => {
        d.lessons[0].requires = ['absent'];
      },
    ],
    [
      'dependency',
      (d) => {
        d.lessons[0].requires = [d.lessons[0].key];
      },
    ],
    [
      'backwards',
      (d) => {
        d.lessons[0].week = 4;
      },
    ],
    [
      'cycle',
      (d) => {
        d.lessons[0].requires = [d.lessons[2].key];
      },
    ],
    [
      'order',
      (d) => {
        [d.lessons[1], d.lessons[0]] = [d.lessons[0], d.lessons[1]];
      },
    ],
    [
      'review',
      (d) => {
        d.lessons[2].questions[0].reviewed = false;
      },
    ],
    [
      'quiz',
      (d) => {
        d.lessons[0].questions = [];
      },
    ],
    [
      'choices',
      (d) => {
        d.lessons[1].questions[1].options = ['é', ' e\u0301 ', 'c', 'd'];
      },
    ],
    [
      'answer',
      (d) => {
        d.lessons[0].questions[1].correctOptionIndex = -1;
      },
    ],
    [
      'rubric',
      (d) => {
        d.lessons[11].rubric[0].points = 10;
      },
    ],
    [
      'mastery',
      (d) => {
        d.lessons[0].questions[0].prompt = 'Changed target';
      },
    ],
    [
      'topic',
      (d) => {
        d.syllabus.requiredTopics = ['Not mentioned anywhere'];
      },
    ],
  ];
  it.each(blockers)('blocks %s', (code, mutate) => {
    expect(change(mutate)).toContainEqual(
      expect.objectContaining({ code, level: 'error' }),
    );
  });
  it('keeps legacy self-study possible and distinguishes warnings from errors', () => {
    const issues = change((d) => {
      d.lessons[4].minutes = 60;
      d.lessons[4].title = d.lessons[3].title;
      d.lessons[0].questions[0].hint = '';
      d.lessons[11].week = null;
      d.lessons[11].requires = [];
    });
    expect(issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(issues.map((i) => i.code)).toEqual(
      expect.arrayContaining([
        'budget',
        'repeatedTitle',
        'unscheduled',
        'feedback',
        'isolated',
      ]),
    );
    const legacy = structuredClone(original);
    legacy.syllabus.requiredTopics = [];
    legacy.lessons = [
      {
        ...legacy.lessons[0],
        type: 'self',
        questions: [],
        minutes: 0,
        week: null,
        objective: '',
        checks: [],
      },
    ];
    expect(inspect(legacy).every((i) => i.level === 'warning')).toBe(true);
  });
  it('only suggests explicitly written week numbers', () => {
    expect(
      [
        'Week 3',
        '第 4 周',
        'week 02',
        'Chapter 1',
        '3',
        'Week 53',
        '第1周 讲义',
      ].map(guessWeek),
    ).toEqual([3, 4, 2, null, null, null, null]);
  });
});
