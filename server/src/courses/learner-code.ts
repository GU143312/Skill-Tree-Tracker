import { createHash } from 'node:crypto';

// A readable lookup code, never used for authorisation or database joins.
export function learnerCode(courseId: string, userId: string) {
  return (
    'ST-' +
    createHash('sha256')
      .update(JSON.stringify([courseId, userId]))
      .digest('hex')
      .slice(0, 12)
      .toUpperCase()
  );
}
