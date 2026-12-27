export type Group = {
  id: string;
  name: string;
  targetDate: string | null;
  _count: { members: number };
};
export type Version = {
  id: string;
  name: string;
  revision: number;
  createdAt: string;
};
export type Member = {
  studentUserId: string;
  code: string;
  rosterName: string | null;
  displayName: string;
  email: string;
  groupId: string | null;
  canEditOfficialTree: boolean;
};
export type Metrics = {
  attempts: number;
  passed: number;
  firstTotal: number;
  firstCorrect: number;
};
export type Person = Metrics & {
  code: string;
  id: string;
  displayName: string;
  groupId: string | null;
  enrolled: boolean;
  completedIds: string[];
  allCompletedIds: string[];
  attemptedIds: string[];
  carriedIds: string[];
  selfIds: string[];
  unresolvedIds: string[];
  lastAt: string | null;
};
export type Unit = Metrics & {
  key: string;
  week: number | null;
  description: string;
  requires: { id: string; title: string }[];
  carried: number;
  self: number;
  unresolved: number;
  id: string;
  title: string;
  quizVersion: number;
  questionCount: number;
  started: number;
  mastered: number;
};
export type QuestionRow = Metrics & {
  itemKey: string;
  options: string[];
  firstChoices: number[];
  version: number;
  correctOptionIndex: number;
  target: string;
  feedback: string[];
  unresolved: number;
  commonMistakes: { index: number; option: string; count: number }[];
  id: string;
  nodeId: string;
  prompt: string;
  incorrect: number;
  correctedIds: string[];
  awaitingIds: string[];
  commonMistake: { option: string; count: number } | null;
};
export type Report = {
  generatedAt: string;
  rosterBasis: 'current';
  courseTitle: string;
  courseRevision: number | null;
  timeZone: string;
  weeks: (number | null)[];
  week: string;
  groups: Group[];
  versions: Version[];
  standalone?: { id: string; title: string; quizVersion: number }[];
  roster: Member[];
  groupId: string | null;
  snapshotId: string | null;
  students: Person[];
  nodes: Unit[];
  questions: QuestionRow[];
  summary: Metrics & {
    learners: number;
    started: number;
    completed: number;
    courseCompleted: number;
    unresolved: number;
    lessonCount: number;
    questionCount: number;
  };
};
export const percent = (numerator: number, denominator: number) =>
  denominator ? Math.round((100 * numerator) / denominator) + '%' : '—';
export const accuracy = (m: Metrics) => percent(m.firstCorrect, m.firstTotal);
