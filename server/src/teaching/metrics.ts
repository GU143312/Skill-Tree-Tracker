import { learnerCode } from '../courses/learner-code';

export type LessonEdition = {
  id: string;
  title: string;
  quizVersion: number;
  week?: number | null;
  description?: string;
  key?: string;
  requires?: { id: string; title: string }[];
};
export type Member = {
  studentUserId: string;
  displayName: string;
  email: string;
  groupId: string | null;
  canEditOfficialTree: boolean;
};
export type GradeItem = {
  itemKey?: string;
  id: string;
  nodeId: string;
  version: number;
  prompt: string;
  options: string[];
  feedback?: string[];
  target?: string;
  correctOptionIndex?: number;
};
export type Finished = {
  reason?: string;
  carriedFrom?: Date | null;
  userId: string;
  displayName: string;
  nodeId: string;
  version: number;
  completedAt: Date;
};
// One observation per real learner and question, regardless of retry count.
export type Observation = {
  userId: string;
  displayName: string;
  questionId: string;
  nodeId: string;
  tries: number;
  firstCorrect: boolean;
  firstChoice: number;
  passed: boolean;
  lastAt: Date;
};

export function computeMetrics(
  allLessons: LessonEdition[],
  questions: GradeItem[],
  roster: Member[],
  grades: Observation[],
  finished: Finished[],
  groupId?: string,
  week?: number | null,
  courseId = '',
) {
  const lessons =
    week === undefined
      ? allLessons
      : allLessons.filter((l) => (l.week ?? null) === week);
  const allEditions = new Map(allLessons.map((n) => [n.id, n.quizVersion]));
  const validQuestions = new Map(
    questions
      .filter((q) => allEditions.get(q.nodeId) === q.version)
      .map((q) => [q.id, q.nodeId]),
  );
  const enrollment = new Map(roster.map((m) => [m.studentUserId, m]));
  const selected = (id: string) =>
    !groupId || (enrollment.get(id)?.groupId ?? 'ungrouped') === groupId;
  const edition = new Map(lessons.map((n) => [n.id, n.quizVersion]));
  const metrics = () => ({
    attempts: 0,
    firstTotal: 0,
    firstCorrect: 0,
    passed: 0,
  });
  function learner(id: string, displayName: string) {
    return {
      id,
      displayName: enrollment.get(id)?.displayName ?? displayName,
      code: learnerCode(courseId, id),
      groupId: enrollment.get(id)?.groupId ?? null,
      enrolled: enrollment.has(id),
      lastAt: null as Date | null,
      completedIds: [] as string[],
      carriedIds: [] as string[],
      selfIds: [] as string[],
      attemptedIds: [] as string[],
      allCompletedIds: [] as string[],
      unresolvedIds: [] as string[],
      ...metrics(),
    };
  }
  const people = new Map<string, ReturnType<typeof learner>>();
  function get(id: string, name: string, at?: Date) {
    const person = people.get(id) ?? learner(id, name);
    if (at && (!person.lastAt || at > person.lastAt)) person.lastAt = at;
    people.set(id, person);
    return person;
  }
  const total = metrics();
  const rows = new Map(
    lessons.map((n) => [
      n.id,
      {
        ...n,
        ...metrics(),
        started: new Set<string>(),
        mastered: new Set<string>(),
        unresolved: new Set<string>(),
        carried: 0,
        self: 0,
        questionCount: 0,
      },
    ]),
  );
  const items = new Map(
    questions
      .filter((q) => edition.get(q.nodeId) === q.version)
      .map((q) => {
        rows.get(q.nodeId)!.questionCount++;
        return [
          q.id,
          {
            ...q,
            ...metrics(),
            unresolved: 0,
            correctedIds: [] as string[],
            awaitingIds: [] as string[],
            firstChoices: q.options.map(() => 0),
            wrongChoices: q.options.map(() => 0),
          },
        ];
      }),
  );
  for (const m of roster)
    if (selected(m.studentUserId)) get(m.studentUserId, m.displayName);
  // The cohort belongs to the selected course edition. A week filter must not
  // erase ungrouped learners whose evidence is confined to another week.
  const masteredAll = new Map<string, Set<string>>();
  for (const e of finished) {
    if (!selected(e.userId) || allEditions.get(e.nodeId) !== e.version)
      continue;
    const set = masteredAll.get(e.userId) ?? new Set<string>();
    if (!set.has(e.nodeId))
      get(e.userId, e.displayName).allCompletedIds.push(e.nodeId);
    set.add(e.nodeId);
    masteredAll.set(e.userId, set);
  }
  const attempted = new Map<string, Set<string>>();
  for (const event of finished) {
    if (!selected(event.userId) || edition.get(event.nodeId) !== event.version)
      continue;
    const row = rows.get(event.nodeId)!;
    if (row.mastered.has(event.userId)) continue;
    row.started.add(event.userId);
    row.mastered.add(event.userId);
    const carried = event.reason === 'carry';
    const person = get(
      event.userId,
      event.displayName,
      carried ? (event.carriedFrom ?? undefined) : event.completedAt,
    );
    person.completedIds.push(event.nodeId);
    if (carried) {
      person.carriedIds.push(event.nodeId);
      row.carried++;
    }
    if (event.reason === 'self') {
      person.selfIds.push(event.nodeId);
      row.self++;
    }
  }
  for (const entry of grades) {
    if (
      validQuestions.get(entry.questionId) !== entry.nodeId ||
      !selected(entry.userId)
    )
      continue;
    get(entry.userId, entry.displayName);
    const q = items.get(entry.questionId);
    if (!q || q.nodeId !== entry.nodeId || !selected(entry.userId)) continue;
    const person = get(entry.userId, entry.displayName, entry.lastAt);
    const row = rows.get(entry.nodeId)!;
    row.started.add(entry.userId);
    const ids = attempted.get(entry.userId) ?? new Set<string>();
    if (!ids.has(entry.nodeId)) person.attemptedIds.push(entry.nodeId);
    ids.add(entry.nodeId);
    attempted.set(entry.userId, ids);
    // Formal corrections follow first misses even when lesson mastery was carried.
    if (!entry.firstCorrect)
      (entry.passed ? q.correctedIds : q.awaitingIds).push(entry.userId);
    if (!entry.passed && !row.mastered.has(entry.userId)) {
      person.unresolvedIds.push(entry.questionId);
      row.unresolved.add(entry.userId);
      q.unresolved++;
    }
    if (entry.firstChoice >= 0 && entry.firstChoice < q.options.length)
      q.firstChoices[entry.firstChoice]++;
    if (
      !entry.firstCorrect &&
      entry.firstChoice >= 0 &&
      entry.firstChoice < q.options.length
    )
      q.wrongChoices[entry.firstChoice]++;
    for (const record of [total, row, q, person]) {
      record.attempts += entry.tries;
      record.firstTotal++;
      if (entry.firstCorrect) record.firstCorrect++;
      if (entry.passed) record.passed++;
    }
  }
  const students = [...people.values()].sort(
    (a, b) =>
      a.displayName.localeCompare(b.displayName) ||
      a.code.localeCompare(b.code),
  );
  return {
    summary: {
      ...total,
      learners: students.length,
      courseCompleted: students.filter(
        (s) =>
          allLessons.length > 0 &&
          s.allCompletedIds.length === allLessons.length,
      ).length,
      unresolved: students.reduce((sum, p) => sum + p.unresolvedIds.length, 0),
      started: students.filter(
        (s) => s.attempts > 0 || s.completedIds.length > 0,
      ).length,
      completed: students.filter(
        (s) => lessons.length > 0 && s.completedIds.length === lessons.length,
      ).length,
      lessonCount: lessons.length,
      questionCount: items.size,
    },
    students,
    nodes: [...rows.values()].map(
      ({ started, mastered, unresolved, ...row }) => ({
        ...row,
        unresolved: unresolved.size,
        started: started.size,
        mastered: mastered.size,
      }),
    ),
    questions: [...items.values()]
      .map(({ wrongChoices, options, ...item }) => {
        const incorrect = item.firstTotal - item.firstCorrect;
        const count = Math.max(0, ...wrongChoices);
        return {
          ...item,
          correctedIds: item.correctedIds.sort(),
          awaitingIds: item.awaitingIds.sort(),
          options,
          commonMistakes: count
            ? wrongChoices.flatMap((v, i) =>
                v === count ? [{ index: i, option: options[i], count }] : [],
              )
            : [],
          incorrect,
          commonMistake: count
            ? { option: options[wrongChoices.indexOf(count)], count }
            : null,
        };
      })
      .sort(
        (a, b) =>
          b.incorrect - a.incorrect ||
          b.firstTotal - a.firstTotal ||
          a.id.localeCompare(b.id),
      ),
  };
}
