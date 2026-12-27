import { stamp, type CourseDocument, type Design } from './types';

export const maxDraftBytes = 3 * 1024 * 1024;

export function payloadSize(body: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(body)).byteLength;
  return {
    bytes,
    nearLimit: bytes >= maxDraftBytes * 0.8,
    tooLarge: bytes > maxDraftBytes,
  };
}

export function draftRequest(
  doc: CourseDocument,
  server: Design,
  rebase?: Design,
) {
  // Measure the exact body passed to httpClient, including the conflict stamp.
  const body = {
    ...stamp(rebase ?? server),
    document: doc,
    ...(rebase ? { rebase: true } : {}),
  };
  return { body, ...payloadSize(body) };
}

export function exportDraft(doc: CourseDocument) {
  const createdAt = new Date().toISOString();
  const file = new Blob(
    [
      JSON.stringify(
        {
          type: 'skill-tree-tracker/design',
          format: 1,
          createdAt,
          document: doc,
        },
        null,
        2,
      ),
    ],
    { type: 'application/json;charset=utf-8' },
  );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = 'private-design-' + createdAt.replace(/[:.]/g, '-') + '.json';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
