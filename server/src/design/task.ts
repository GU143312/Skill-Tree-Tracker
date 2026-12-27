import { createHash } from 'node:crypto';
import type { Material } from './document';

// Keep the v1.3 checklist signature byte-for-byte. A change of title, hint,
// scheduling or submission availability does not redefine the learner's task.
export function taskIdentity(m: Pick<Material, 'task' | 'checks' | 'rubric'>) {
  const signature = JSON.stringify([
    m.task,
    m.checks,
    m.rubric.map(({ label, points }) => ({ label, points })),
  ]);
  return {
    signature,
    taskKey: createHash('sha256').update(signature).digest('hex'),
  };
}
