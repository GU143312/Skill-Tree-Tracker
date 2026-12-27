import { z } from 'zod';
import { answerChoices } from '../assessment/quiz-integrity';
import { questionDifficultySchema } from '../assessment/assessment.schema';

export const assets = [
  'orders.csv',
  'valid-orders.csv',
  'library.sql',
  'guide.md',
  'report.md',
] as const;
export type Asset = (typeof assets)[number];
const key = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/);
const line = z.string().max(500);
const text = z.string().max(5000);

// An incomplete draft must survive reloads. Check instructional validity at
// preview/publication, not on every keystroke.
export const materialSchema = z
  .object({
    key,
    project: z.literal('sales-brief').optional(),
    week: z.number().int().min(1).max(52).nullable(),
    minutes: z.number().int().min(0).max(600),
    objective: text,
    input: text,
    example: z.string().max(12000),
    output: text,
    task: text,
    checks: z.array(line).max(16),
    misconception: text,
    assets: z.array(z.enum(assets)).max(5),
    rubric: z
      .array(
        z
          .object({ label: line, points: z.number().int().min(1).max(100) })
          .strict(),
      )
      .max(10),
    type: z.enum(['self', 'quiz']),
  })
  .strict();

export const quizSchema = z
  .object({
    itemKey: key.optional(),
    prompt: text,
    target: line.default(''),
    options: z.array(z.string().max(3000)).length(4),
    correctOptionIndex: z.number().int().min(-1).max(3),
    difficulty: questionDifficultySchema,
    hint: z.string().max(1000),
    explanation: z.string().max(3000),
    feedback: z.array(z.string().max(1000)).length(4),
    reviewed: z.boolean(),
  })
  .strict();
export const lessonSchema = materialSchema
  .extend({
    title: z.string().max(200),
    description: text,
    requires: z.array(key).max(100),
    locked: z.boolean(),
    questions: z.array(quizSchema).max(40),
    mastery: z.enum(['unset', 'keep', 'retake']),
  })
  .strict();
export const syllabusSchema = z
  .object({
    weeks: z.number().int().min(1).max(52),
    weeklyMinutes: z.number().int().min(1).max(10080),
    requiredTopics: z.array(line).max(40),
    memo: text,
  })
  .strict();
export const documentSchema = z
  .object({
    syllabus: syllabusSchema,
    lessons: z.array(lessonSchema).max(150),
  })
  .strict();
export type CourseDocument = z.infer<typeof documentSchema>;
export type Lesson = z.infer<typeof lessonSchema>;
export type Quiz = z.infer<typeof quizSchema>;
export type Material = z.infer<typeof materialSchema>;

export function materialOf(lesson: Lesson) {
  const {
    key,
    week,
    minutes,
    objective,
    input,
    example,
    output,
    task,
    checks,
    misconception,
    assets,
    rubric,
    type,
  } = lesson;
  return {
    key,
    ...(lesson.project ? { project: lesson.project } : {}),
    week,
    minutes,
    objective,
    input,
    example,
    output,
    task,
    checks,
    misconception,
    assets,
    rubric,
    type,
  };
}
export const stampSchema = z
  .object({
    draftId: z.string().min(1).nullable(),
    expectedRevision: z.number().int().nonnegative(),
    baseRevision: z.number().int().nonnegative(),
  })
  .strict();
export const saveSchema = stampSchema
  .extend({ document: documentSchema, rebase: z.boolean().optional() })
  .strict();
export const publishSchema = stampSchema
  .extend({
    impactToken: z.string().min(1),
    acceptWarnings: z.boolean().default(false),
  })
  .strict();
export type Stamp = z.infer<typeof stampSchema>;
export type Issue = {
  level: 'error' | 'warning';
  code: string;
  key?: string;
  question?: number;
  detail?: string;
};
const simple = (s: string) => s.trim().normalize('NFC');
function scoringRule(q: Quiz) {
  return JSON.stringify([
    simple(q.prompt),
    q.options.map(simple),
    q.correctOptionIndex,
  ]);
}

// A v1.3 draft has no keys. Only an exact, unambiguous scoring rule may
// recover the live key. A changed or ambiguous item requires explicit review.
export function recoverItemKeys(
  doc: CourseDocument,
  live: Map<string, Lesson>,
) {
  for (const lesson of doc.lessons) {
    const old = live.get(lesson.key)?.questions;
    if (!old?.length) continue;
    const used = new Set(lesson.questions.map((q) => q.itemKey));
    for (const q of lesson.questions) {
      if (q.itemKey) continue;
      const rule = scoringRule(q);
      const matches = old.filter((prior) => scoringRule(prior) === rule);
      if (
        matches.length === 1 &&
        !used.has(matches[0].itemKey) &&
        lesson.questions.filter((item) => scoringRule(item) === rule).length ===
          1
      )
        q.itemKey = matches[0].itemKey;
    }
  }
  return doc;
}

export function newAssessment(a: Lesson, b: Lesson) {
  const scores = (l: Lesson) =>
    l.questions.map((q) => JSON.stringify([q.itemKey, scoringRule(q)])).sort();
  return (
    a.type !== b.type || JSON.stringify(scores(a)) !== JSON.stringify(scores(b))
  );
}
export function sameQuiz(a: Lesson, b: Lesson) {
  const display = (l: Lesson) =>
    l.questions.map((q) => [
      q.itemKey,
      scoringRule(q),
      q.target.trim(),
      q.difficulty,
      q.hint,
      q.explanation,
      q.feedback,
    ]);
  return (
    a.type === b.type &&
    JSON.stringify(display(a)) === JSON.stringify(display(b))
  );
}

export function inspect(
  doc: CourseDocument,
  live: CourseDocument = { ...doc, lessons: [] },
  strict = false,
) {
  const issues: Issue[] = [];
  const { lessons, syllabus } = doc;
  const keys = new Map(lessons.map((n) => [n.key, n]));
  const old = new Map(live.lessons.map((n) => [n.key, n]));
  const totals = new Map<number, number>();
  const titles = new Set<string>(),
    seen = new Set<string>(),
    path = new Set<string>();
  const connected = new Set<string>();
  const issue = (
    code: string,
    k?: string,
    i?: number,
    detail?: string,
    warn = false,
  ) => {
    issues.push({
      level: warn ? 'warning' : 'error',
      code,
      key: k,
      question: i,
      detail,
    });
  };
  if (!lessons.length) issue('empty');
  const unique = new Set<string>();
  const prompts = new Set<string>();
  const itemKeys = new Set<string>();
  for (const lesson of lessons) {
    const { key: k, title, questions, week } = lesson;
    if (unique.has(k)) issue('key', k);
    unique.add(k);
    if (!title.trim()) issue('title', k);
    const lower = simple(title).toLowerCase();
    if (titles.has(lower))
      issue('repeatedTitle', k, undefined, undefined, true);
    titles.add(lower);
    if (week === null) issue('unscheduled', k, undefined, undefined, !strict);
    else {
      if (week > syllabus.weeks) issue('week', k);
      totals.set(week, (totals.get(week) ?? 0) + lesson.minutes);
    }
    if (
      !lesson.minutes ||
      !lesson.objective.trim() ||
      !lesson.task.trim() ||
      !lesson.checks.some((s) => s.trim())
    )
      issue('incomplete', k, undefined, undefined, !strict);
    if (
      strict &&
      (!lesson.example.trim() ||
        !lesson.input.trim() ||
        !lesson.output.trim() ||
        !lesson.misconception.trim() ||
        !lesson.description.trim())
    )
      issue('example', k);
    if (
      lesson.rubric.length &&
      (lesson.rubric.some((r) => !r.label.trim()) ||
        lesson.rubric.reduce((s, row) => s + row.points, 0) !== 100)
    )
      issue('rubric', k);
    if (
      lesson.project &&
      (k !== 'orders.deliver' || !lesson.rubric.length || !lesson.task.trim())
    )
      issue('project', k);
    if (new Set(lesson.requires).size !== lesson.requires.length)
      issue('duplicateEdge', k);
    for (const parent of lesson.requires) {
      const source = keys.get(parent);
      if (!source || parent === k) issue('dependency', k, undefined, parent);
      else {
        if (week && source.week && week < source.week)
          issue('backwards', k, undefined, source.title);
        if (week && source.week === week && !unique.has(parent))
          issue('order', k, undefined, source.title);
        connected.add(k);
        connected.add(parent);
      }
    }
    if (
      (lesson.type === 'quiz') !== !!questions.length ||
      (strict && questions.length < 2)
    )
      issue('quiz', k);
    const before = old.get(k);
    if (before && newAssessment(lesson, before) && lesson.mastery === 'unset')
      issue('mastery', k);
    questions.forEach((q, i) => {
      if (q.itemKey) {
        if (itemKeys.has(q.itemKey)) issue('itemKey', k, i);
        itemKeys.add(q.itemKey);
      }
      if (!q.prompt.trim()) issue('prompt', k, i);
      if (strict && !q.target.trim()) issue('target', k, i);
      const p = simple(q.prompt);
      if (prompts.has(p)) issue('duplicatePrompt', k, i, undefined, !strict);
      prompts.add(p);
      if (!answerChoices.safeParse(q.options).success) issue('choices', k, i);
      if (q.correctOptionIndex < 0 || q.correctOptionIndex >= q.options.length)
        issue('answer', k, i);
      if (!q.reviewed) issue('review', k, i);
      if (
        !q.hint.trim() ||
        !q.explanation.trim() ||
        q.feedback.some((t) => !t.trim())
      )
        issue('feedback', k, i, undefined, !strict);
    });
  }
  function walk(k: string) {
    if (path.has(k)) {
      issue('cycle', k);
      return;
    }
    if (seen.has(k)) return;
    path.add(k);
    for (const parent of keys.get(k)?.requires ?? []) walk(parent);
    path.delete(k);
    seen.add(k);
  }
  for (const lesson of lessons) {
    walk(lesson.key);
    if (lessons.length > 1 && !connected.has(lesson.key))
      issue('isolated', lesson.key, undefined, undefined, true);
  }
  for (const [week, total] of totals)
    if (total > syllabus.weeklyMinutes)
      issue('budget', undefined, undefined, String(week), true);
  for (const topic of syllabus.requiredTopics) {
    const match = topic.trim().toLowerCase();
    if (
      match &&
      !lessons.some((l) =>
        [l.title, l.description, l.objective, l.task].some((t) =>
          t.toLowerCase().includes(match),
        ),
      )
    )
      issue('topic', undefined, undefined, topic);
  }
  return issues;
}
