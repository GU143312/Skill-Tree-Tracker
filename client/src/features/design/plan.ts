import type { CourseDocument, Unit, Quiz } from './types';

export const blankQuiz = (): Quiz => ({
  itemKey: crypto.randomUUID(),
  target: '',
  prompt: '',
  options: ['', '', '', ''],
  correctOptionIndex: -1,
  difficulty: 'medium',
  hint: '',
  explanation: '',
  feedback: ['', '', '', ''],
  reviewed: false,
});
export const blankUnit = (week: number | null): Unit => ({
  key: 'local.' + crypto.randomUUID(),
  title: '',
  description: '',
  minutes: 30,
  week,
  locked: false,
  type: 'self',
  requires: [],
  mastery: 'unset',
  objective: '',
  task: '',
  misconception: '',
  input: '',
  example: '',
  output: '',
  checks: [],
  assets: [],
  rubric: [],
  questions: [],
});
export type TopicSlot = { topic: string; week: number | null; minutes: number };

// This is a schedule, not generated coursework. Never interpret private notes,
// replace existing units or consume time already allocated in a week.
export function topicSlots(doc: CourseDocument, minutes: number): TopicSlot[] {
  const { weeks, weeklyMinutes, requiredTopics } = doc.syllabus;
  const remaining = Array<number>(weeks).fill(weeklyMinutes);
  for (const n of doc.lessons)
    if (n.week && n.week <= weeks) remaining[n.week - 1] -= n.minutes;
  const seen = new Set<string>();
  const slots: TopicSlot[] = [];
  let w = 0;
  for (const raw of requiredTopics) {
    const topic = raw.trim(),
      match = topic.toLowerCase();
    if (
      !match ||
      seen.has(match) ||
      doc.lessons.some((l) =>
        [l.title, l.description, l.objective, l.task].some((x) =>
          x.toLowerCase().includes(match),
        ),
      )
    )
      continue;
    seen.add(match);
    while (w < weeks && remaining[w] < minutes) w++;
    if (w < weeks) remaining[w] -= minutes;
    slots.push({ topic, week: w >= weeks ? null : w + 1, minutes });
  }
  return slots;
}
export function addTopics(
  doc: CourseDocument,
  slots: TopicSlot[],
  linked: boolean,
): CourseDocument {
  const lessons = [...doc.lessons];
  let previous: string | undefined;
  for (const { topic, week, minutes } of slots) {
    const fresh = {
      ...blankUnit(week),
      title: topic.slice(0, 200),
      objective: topic.length > 200 ? topic : '',
      minutes,
      requires: linked && previous ? [previous] : [],
    };
    const index = lessons.findIndex(
      (n) => (n.week ?? Infinity) > (week ?? Infinity),
    );
    lessons.splice(index < 0 ? lessons.length : index, 0, fresh);
    previous = fresh.key;
  }
  return { ...doc, lessons };
}
export const changeUnit = (
  doc: CourseDocument,
  key: string,
  patch: Partial<Unit>,
): CourseDocument => ({
  ...doc,
  lessons: doc.lessons.map((u) => (u.key !== key ? u : { ...u, ...patch })),
});
export function copyUnit(doc: CourseDocument, original: Unit, title: string) {
  const duplicate: Unit = {
    ...structuredClone(original),
    key: blankUnit(null).key,
    title: title.slice(0, 200),
    mastery: 'unset',
    questions: original.questions.map((q) => ({
      ...q,
      itemKey: crypto.randomUUID(),
      reviewed: false,
    })),
  };
  delete duplicate.project;
  const lessons = [...doc.lessons];
  lessons.splice(
    lessons.findIndex((u) => u.key === original.key) + 1,
    0,
    duplicate,
  );
  return { doc: { ...doc, lessons }, duplicate };
}
export function removeUnit(doc: CourseDocument, key: string): CourseDocument {
  return {
    ...doc,
    lessons: doc.lessons
      .filter((u) => u.key !== key)
      .map((u) => ({ ...u, requires: u.requires.filter((k) => k !== key) })),
  };
}
export function moveUnits(
  doc: CourseDocument,
  keys: string[],
  week: number | null,
  before?: string,
): CourseDocument {
  if (before && keys.includes(before)) return doc;
  const moved = doc.lessons
    .filter((u) => keys.includes(u.key))
    .map((u) => ({ ...u, week }));
  const others = doc.lessons.filter((u) => !keys.includes(u.key));
  let index = others.findIndex((u) => u.key === before);
  if (index < 0)
    index = others.findIndex((u) => (u.week ?? Infinity) > (week ?? Infinity));
  others.splice(index < 0 ? others.length : index, 0, ...moved);
  return { ...doc, lessons: others };
}
export function shiftUnit(
  doc: CourseDocument,
  key: string,
  delta: 1 | -1,
): CourseDocument {
  const next = doc.lessons.slice();
  const from = next.findIndex((l) => l.key === key);
  if (from < 0) return doc;
  let to = from + delta;
  while (next[to] && next[to].week !== next[from].week) to += delta;
  if (!next[to]) return doc;
  [next[from], next[to]] = [next[to], next[from]];
  return { ...doc, lessons: next };
}
export function schedule(doc: CourseDocument) {
  const units = new Map(doc.lessons.map((l) => [l.key, l]));
  const index = new Map(doc.lessons.map((l, i) => [l.key, i]));
  const visited = new Set<string>(),
    active = new Set<string>();
  const plan = new Map<string, Unit>();
  const levels = new Map<string, number>();
  const conflicts = new Set<string>();
  let cycle = false;
  function place(l: Unit) {
    if (visited.has(l.key)) return;
    if (active.has(l.key)) {
      cycle = true;
      return;
    }
    active.add(l.key);
    let { week } = l;
    let level = 0;
    for (const key of l.requires) {
      const parent = units.get(key);
      if (!parent) continue;
      place(parent);
      const required = plan.get(key)?.week;
      if (
        l.week &&
        parent.week &&
        (parent.week > l.week ||
          (parent.week === l.week && index.get(key)! >= index.get(l.key)!))
      )
        conflicts.add(l.key);
      if (required && week) week = Math.max(required, week);
      level = Math.max(level, (levels.get(key) ?? 0) + 1);
    }
    levels.set(l.key, level);
    active.delete(l.key);
    visited.add(l.key);
    plan.set(l.key, { ...l, week });
  }
  for (const l of doc.lessons) place(l);
  const lessons = Array.from(plan.values()).sort(
    (a, b) => (a.week ?? 99) - (b.week ?? 99),
  );
  const fixes = lessons.flatMap((l, i) => {
    const original = units.get(l.key)!;
    const from = index.get(l.key)!;
    const position =
      doc.lessons.slice(0, from).filter((n) => n.week === original.week)
        .length + 1;
    const next =
      lessons.slice(0, i).filter((n) => n.week === l.week).length + 1;
    return original.week !== l.week || position !== next
      ? [
          {
            key: l.key,
            title: l.title,
            from: original.week,
            to: l.week,
            position,
            next,
          },
        ]
      : [];
  });
  return { cycle, levels, conflicts, fixes, proposal: { ...doc, lessons } };
}
export function weekGroups(doc: CourseDocument) {
  const weeks = Array.from({ length: doc.syllabus.weeks }, (_, i) => i + 1);
  const outside = [
    ...new Set(
      doc.lessons.flatMap((u) =>
        u.week && u.week > weeks.length ? [u.week] : [],
      ),
    ),
  ].sort((a, b) => a - b);
  return [...weeks, ...outside, null].map((week) => {
    const units = doc.lessons.filter((l) => l.week === week);
    const total = units.reduce((s, l) => s + l.minutes, 0);
    return {
      week,
      units,
      total,
      over: week != null && total > doc.syllabus.weeklyMinutes,
    };
  });
}
type ScoringField = 'added' | 'removed' | 'prompt' | 'choices' | 'answer';
export function scoringDetails(before: Unit, next: Unit) {
  const old = new Map(
    before.questions.map((q, index) => [q.itemKey, { q, index }]),
  );
  const clean = (s: string) => s.trim().normalize('NFC');
  const changes: { from?: number; to?: number; fields: ScoringField[] }[] = [];
  next.questions.forEach((item, index) => {
    const prior = item.itemKey ? old.get(item.itemKey) : undefined;
    if (!prior) {
      changes.push({ to: index + 1, fields: ['added'] });
      return;
    }
    const fields: ScoringField[] = [];
    if (clean(item.prompt) !== clean(prior.q.prompt)) fields.push('prompt');
    if (!same(item.options.map(clean), prior.q.options.map(clean)))
      fields.push('choices');
    if (item.correctOptionIndex !== prior.q.correctOptionIndex)
      fields.push('answer');
    if (fields.length)
      changes.push({ from: prior.index + 1, to: index + 1, fields });
    old.delete(item.itemKey);
  });
  for (const { index } of old.values())
    changes.push({ from: index + 1, fields: ['removed'] });
  return changes;
}
export function changedQuiz(before: Unit | undefined, unit: Unit) {
  if (!before) return false;
  const clean = (s: string) => s.trim().normalize('NFC');
  const quiz = (l: Unit) =>
    JSON.stringify(
      l.questions
        .map((q) =>
          JSON.stringify([
            q.itemKey,
            clean(q.prompt),
            q.options.map(clean),
            q.correctOptionIndex,
          ]),
        )
        .sort(),
    );
  return before.type !== unit.type || quiz(before) !== quiz(unit);
}
export const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

type Delta = { label: string; field: string; old: string; next: string };
// Match lessons by stable key, not the visible position. A reordered
// course should not generate a spurious change for every prompt.
export function differences(a: CourseDocument, b: CourseDocument) {
  const rows: Delta[] = [];
  const show = (v: unknown): string =>
    v === undefined || v === null || v === ''
      ? '—'
      : Array.isArray(v)
        ? v.map(show).join(' / ')
        : typeof v === 'object'
          ? JSON.stringify(v)
          : String(v);
  const compare = (label: string, k: string, left: unknown, right: unknown) => {
    if (!same(left, right))
      rows.push({ label, field: k, old: show(left), next: show(right) });
  };
  for (const k of Object.keys(
    b.syllabus,
  ) as (keyof CourseDocument['syllabus'])[])
    compare('', k, a.syllabus[k], b.syllabus[k]);
  const keys = new Set([...a.lessons, ...b.lessons].map((u) => u.key));
  for (const key of keys) {
    const i = a.lessons.findIndex((u) => u.key === key),
      j = b.lessons.findIndex((u) => u.key === key);
    const old = a.lessons[i],
      next = b.lessons[j],
      title = next?.title || old?.title || key;
    if (!old || !next) {
      compare(
        title,
        'lesson',
        old?.title || (old ? key : null),
        next?.title || (next ? key : null),
      );
      continue;
    }
    compare(title, 'order', i + 1, j + 1);
    for (const k of new Set([
      ...Object.keys(old),
      ...Object.keys(next),
    ] as (keyof Unit)[])) {
      if (k === 'questions') {
        const index = (items: Quiz[]) =>
          new Map(items.map((q, i) => [q.itemKey ?? '#' + i, { q, i }]));
        const a = index(old.questions),
          b = index(next.questions);
        for (const id of new Set([...a.keys(), ...b.keys()])) {
          const left = a.get(id),
            right = b.get(id);
          const label = title + ' · Q' + ((right ?? left)!.i + 1);
          if (!left || !right) {
            compare(
              label,
              'prompt',
              left?.q.prompt ?? null,
              right?.q.prompt ?? null,
            );
            continue;
          }
          compare(label, 'order', left.i + 1, right.i + 1);
          for (const field of Object.keys(right.q) as (keyof Quiz)[]) {
            if (field !== 'itemKey')
              compare(label, field, left.q[field], right.q[field]);
          }
        }
      } else compare(title, k, old[k], next[k]);
    }
  }
  return rows;
}
