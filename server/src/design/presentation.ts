import { z } from 'zod';
import { quizSchema, type Lesson } from './document';

// Grading rows stay immutable. A snapshot can select a different explanation
// and order without introducing a new question ID or copying student attempts.
const entry = quizSchema
  .pick({
    itemKey: true,
    target: true,
    difficulty: true,
    hint: true,
    explanation: true,
    feedback: true,
  })
  .required();
export const presentationSchema = z.object({
  version: z.number().int(),
  items: z.array(entry).max(40),
});
type Presentation = z.infer<typeof presentationSchema>;

export function presentationOf(lesson: Lesson, version: number): Presentation {
  return {
    version,
    items: lesson.questions.map((q) =>
      entry.parse({
        itemKey: q.itemKey,
        target: q.target.trim(),
        difficulty: q.difficulty,
        hint: q.hint,
        explanation: q.explanation,
        feedback: q.feedback,
      }),
    ),
  };
}

export function presentation(value: unknown) {
  if (!value) return null;
  const parsed = presentationSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

type Scored = { itemKey: string; version: number };
export function withFeedback<T extends Scored>(
  q: T,
  display: Presentation | null,
): T {
  if (!display || display.version !== q.version) return q;
  const item = display.items.find((e) => e.itemKey === q.itemKey);
  if (!item) return q;
  return {
    ...q,
    learningTarget: item.target || null,
    difficulty: item.difficulty,
    hint: item.hint || null,
    explanation: item.explanation || null,
    choiceFeedback: item.feedback,
  };
}

export function presentQuestions<T extends Scored>(
  rows: T[],
  value: unknown,
): T[] {
  const display = presentation(value);
  if (!display) return rows;
  const order = new Map(display.items.map((q, i) => [q.itemKey, i]));
  return rows
    .map((q) => withFeedback(q, display))
    .sort((a, b) =>
      a.version === display.version && b.version === display.version
        ? (order.get(a.itemKey) ?? Infinity) -
          (order.get(b.itemKey) ?? Infinity)
        : 0,
    );
}
