import { expect, it } from 'vitest';
import { draftRequest, maxDraftBytes, payloadSize } from './draftSize';
import type { CourseDocument, Design } from './types';

it('counts serialized UTF-8 bytes, including copied lessons, JSON escapes and non-BMP characters', () => {
  const unit = { example: 'Project note "中文"\n\\ 🎨' };
  const body = { lessons: [unit, { ...unit }] };
  expect(payloadSize(body).bytes).toBe(new Blob([JSON.stringify(body)]).size);
  expect(payloadSize(body).bytes).toBeGreaterThan(JSON.stringify(body).length);
});
it('warns before the 3 MiB limit and accepts exactly the limit', () => {
  const example = (n: number) =>
    payloadSize({ text: 'x'.repeat(n - JSON.stringify({ text: '' }).length) });
  expect(example(Math.floor(0.79 * maxDraftBytes)).nearLimit).toBe(false);
  expect(example(Math.ceil(0.8 * maxDraftBytes)).nearLimit).toBe(true);
  expect(example(maxDraftBytes)).toMatchObject({
    bytes: maxDraftBytes,
    tooLarge: false,
  });
  expect(example(maxDraftBytes + 1).tooLarge).toBe(true);
});
it('counts the exact stamp and rebase flag for a conflict save', () => {
  const base = { draftId: null, revision: 2, liveRevision: 7 } as Design;
  const next = { ...base, draftId: 'id', revision: 3 };
  const doc = { lessons: [] } as unknown as CourseDocument;
  const ordinary = draftRequest(doc, base);
  const resolved = draftRequest(doc, base, next);
  expect(resolved.body).toEqual({
    document: doc,
    draftId: 'id',
    expectedRevision: 3,
    baseRevision: 7,
    rebase: true,
  });
  expect(resolved.bytes).toBeGreaterThan(ordinary.bytes);
  expect(resolved.bytes).toBe(JSON.stringify(resolved.body).length);
});
