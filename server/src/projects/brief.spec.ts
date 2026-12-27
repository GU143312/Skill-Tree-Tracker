import { sumBrief, validateReview, type ReviewInput, type Task } from './brief';

const valid = {
  basis: '净额',
  explanation: '去重',
  conclusion: '一笔',
  validRows: '1',
  regions: [
    { name: 'A', amount: '0.1' },
    { name: 'B', amount: '0.20' },
  ],
};
describe('Sales brief validation', () => {
  it('totals integer cents without grading amounts or interpreting text', () => {
    expect(sumBrief({ ...valid, conclusion: 'print(42)' })).toBe(30);
    expect(
      sumBrief({ ...valid, regions: [{ name: 'Unknown', amount: '0.00' }] }),
    ).toBe(0);
  });
  it.each(['', '3.141', '-1', '3e2', '1,200', '12.', 'NaN'])(
    'rejects %s on submission',
    (amount) => {
      expect(() =>
        sumBrief({ ...valid, regions: [{ name: 'A', amount }] }),
      ).toThrow();
    },
  );
  it('rejects blank evidence, fractional row counts and duplicate region labels', () => {
    for (const invalid of [
      { validRows: '1.1' },
      { regions: [] },
      { explanation: '  ' },
      { regions: [valid.regions[0], { name: ' a ', amount: '1.00' }] },
    ]) {
      expect(() => sumBrief({ ...valid, ...invalid })).toThrow();
    }
  });
  it('enforces rubric bounds and requires the in-class step only when marked', () => {
    const spec: Task['spec'] = {
      title: 'Course',
      task: 'Report',
      checks: [],
      rubric: [{ label: 'Summary', points: 100, inClass: false }],
    };
    const input: ReviewInput = {
      requestId: 'test',
      outcome: 'approved',
      scores: [100],
      feedback: '',
      checkedInClass: false,
    };
    expect(() => validateReview(input, spec)).not.toThrow();
    spec.rubric[0].inClass = true;
    expect(() => validateReview(input, spec)).toThrow();
    expect(() =>
      validateReview({ ...input, checkedInClass: true }, spec),
    ).not.toThrow();
  });
});
