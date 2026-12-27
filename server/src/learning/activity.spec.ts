import { dayKeys, activityDays, type ActivityAttempt } from './activity';
import { localDay } from './tracking';
const now = new Date('2026-03-09T02:00:00Z'),
  zone = 'Asia/Shanghai';
const place = { nodeId: 'abc', title: 'One', current: true };
const attempt = (at: string): ActivityAttempt => ({
  ...place,
  questionId: 'first',
  prompt: 'Q1',
  version: 1,
  isCorrect: true,
  first: false,
  selectedOptionIndex: 0,
  createdAt: new Date(at),
});
describe('Learning calendar', () => {
  it('keeps local midnight half-open and marks unknown coverage instead of zeros', () => {
    const boundary = new Date('2026-03-08T16:00:00Z');
    const days = activityDays(
      now,
      zone,
      7,
      new Date('2026-03-08T00:00:00Z'),
      [{ ...place, firstAt: boundary, lastAt: now }],
      [attempt('2026-03-08T15:59:59.999Z'), attempt(boundary.toISOString())],
      [{ ...place, completedAt: now }],
    );
    expect(days[0]).toMatchObject({
      date: '2026-03-03',
      coverage: 'unknown',
      active: null,
      submissions: 0,
    });
    expect(days.at(-2)).toMatchObject({
      date: '2026-03-08',
      coverage: 'partial',
      submissions: 1,
      active: true,
    });
    expect(days.at(-1)).toMatchObject({
      date: '2026-03-09',
      today: true,
      submissions: 1,
      firstTotal: 0,
      active: true,
      visits: [place],
      self: [place],
    });
  });
  it('does not skip or repeat civil days during DST transitions', () => {
    const ny = 'America/New_York';
    expect(dayKeys(new Date('2026-03-09T05:00Z'), ny, 7)).toEqual([
      '2026-03-03',
      '2026-03-04',
      '2026-03-05',
      '2026-03-06',
      '2026-03-07',
      '2026-03-08',
      '2026-03-09',
    ]);
    expect(localDay(new Date('2026-11-01T05:30Z'), ny)).toBe('2026-11-01');
    expect(localDay(new Date('2026-11-01T06:30Z'), ny)).toBe('2026-11-01');
    const keys = dayKeys(new Date('2026-11-02T10:00Z'), ny, 28);
    expect(new Set(keys).size).toBe(28);
    expect(keys[26]).toBe('2026-11-01');
  });
});
