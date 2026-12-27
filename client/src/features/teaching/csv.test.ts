import { describe, it, expect } from 'vitest';
import { csvText } from './csv';
import { percent } from './types';
describe('Grade export', () => {
  it('preserves Unicode and quoted cells and neutralizes formula-like display names', () => {
    const result = csvText([
      ['姓名', '"A,B"', ' =A1', '@test', '+Name', '-Name', '\tName', 0],
    ]);
    expect(result).toBe(
      '\uFEFF"姓名","""A,B""","\' =A1","\'@test","\'+Name","\'-Name","\'\tName","0"\r\n',
    );
  });
  it('distinguishes zero from no graded attempts', () => {
    expect(percent(0, 1)).toBe('0%');
    expect(percent(0, 0)).toBe('—');
    expect(percent(2, 3)).toBe('67%');
  });
});
