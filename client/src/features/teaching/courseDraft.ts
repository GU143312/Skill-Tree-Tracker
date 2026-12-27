import type { CourseSummary } from '../../types/app';

export type Details = {
  title: string;
  description: string;
  audience: 'open' | 'enrolled';
  timeZone?: string;
};
export type CourseDraft = Details & { base?: string };
const drafts = new Map<string, CourseDraft>();
const key = (course: CourseSummary) =>
  'skill-tree:settings:' + course.ownerUserId + ':' + course.id;

export function saveDraft(course: CourseSummary, value?: CourseDraft) {
  const k = key(course);
  if (value) drafts.set(k, value);
  else drafts.delete(k);
  try {
    if (value) sessionStorage.setItem(k, JSON.stringify(value));
    else sessionStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export function readDraft(course: CourseSummary) {
  const k = key(course);
  const memory = drafts.get(k);
  if (memory) return memory;
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(k) ?? 'null',
    ) as CourseDraft | null;
    if (
      saved &&
      typeof saved.title === 'string' &&
      typeof saved.description === 'string' &&
      ['open', 'enrolled'].includes(saved.audience)
    )
      return saved;
  } catch {
    /* Private windows may disable storage. */
  }
}
