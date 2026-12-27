import { expect, it } from 'vitest';
import { checkBrief, emptyBrief, matches, money, totalCents } from './brief';
const en = (_zh: string, english: string) => english;
it('offers a partial draft but validates before preview, without a built-in answer', () => {
  const v = emptyBrief();
  expect(checkBrief(v, en)).toContain('scope');
  Object.assign(v, {
    basis: 'orders',
    validRows: '13',
    explanation: 'only known',
    conclusion: 'limited',
  });
  expect(totalCents(v)).toBeNull();
  v.regions.forEach((r, i) => {
    r.amount = ['490.00', '300', '290'][i];
  });
  expect(checkBrief(v, en)).toBe('');
  expect(money(totalCents(v))).toBe('¥1,080.00');
  v.regions.push({ name: 'Unknown', amount: '70' });
  expect(checkBrief(v, en)).toBe('');
  expect(money(totalCents(v))).toBe('¥1,150.00');
  v.regions[3].name = ' WEST ';
  expect(checkBrief(v, en)).toContain('once');
});
it('does not associate an old draft by name or task alone', () => {
  const a = { nodeId: 'lesson1', taskKey: 'task' };
  expect(matches(a, { ...a })).toBe(true);
  expect(matches(null, a)).toBe(false);
  expect(matches(a, { ...a, nodeId: 'lesson2' })).toBe(false);
  expect(matches(a, { ...a, taskKey: 'other' })).toBe(false);
});
