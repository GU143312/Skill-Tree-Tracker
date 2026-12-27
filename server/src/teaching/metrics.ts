export type LessonEdition = { id: string; title: string; quizVersion: number };
export type Member = {
  studentUserId: string;
  displayName: string;
  email: string;
  groupId: string | null;
  canEditOfficialTree: boolean;
};
export type GradeItem = {
  id: string;
  nodeId: string;
  version: number;
  prompt: string;
  options: string[];
};
export type Finished = {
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
  lessons: LessonEdition[],
  questions: GradeItem[],
  roster: Member[],
  grades: Observation[],
  finished: Finished[],
  groupId?: string,
) {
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
      displayName,
      groupId: enrollment.get(id)?.groupId ?? null,
      enrolled: enrollment.has(id),
      lastAt: null as Date | null,
      completedIds: [] as string[],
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
          { ...q, ...metrics(), wrongChoices: q.options.map(() => 0) },
        ];
      }),
  );
  for (const m of roster)
    if (selected(m.studentUserId)) get(m.studentUserId, m.displayName);
  for (const event of finished) {
    if (!selected(event.userId) || edition.get(event.nodeId) !== event.version)
      continue;
    const row = rows.get(event.nodeId)!;
    if (row.mastered.has(event.userId)) continue;
    row.started.add(event.userId);
    row.mastered.add(event.userId);
    get(event.userId, event.displayName, event.completedAt).completedIds.push(
      event.nodeId,
    );
  }
  for (const entry of grades) {
    const q = items.get(entry.questionId);
    if (!q || q.nodeId !== entry.nodeId || !selected(entry.userId)) continue;
    const person = get(entry.userId, entry.displayName, entry.lastAt);
    const row = rows.get(entry.nodeId)!;
    row.started.add(entry.userId);
    if (!entry.passed && !row.mastered.has(entry.userId))
      person.unresolvedIds.push(entry.questionId);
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
  const students = [...people.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  );
  return {
    summary: {
      ...total,
      learners: students.length,
      started: students.filter((s) => s.lastAt !== null).length,
      completed: students.filter(
        (s) => lessons.length > 0 && s.completedIds.length === lessons.length,
      ).length,
      lessonCount: lessons.length,
      questionCount: items.size,
    },
    students,
    nodes: [...rows.values()].map(({ started, mastered, ...row }) => ({
      ...row,
      started: started.size,
      mastered: mastered.size,
    })),
    questions: [...items.values()]
      .map(({ wrongChoices, options, ...item }) => {
        const incorrect = item.firstTotal - item.firstCorrect;
        const count = Math.max(0, ...wrongChoices);
        return {
          ...item,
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
