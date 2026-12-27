import type { CourseSummary } from '../../types/app';

export type LessonLink = { id: string; title: string };
export type WeeklyLesson = LessonLink & {
  status: 'mastered' | 'available' | 'locked';
  week: number | null;
  unmet: string[];
  paused: boolean;
  source: string | null;
};
export type Goal = LessonLink & { remaining: number; reached: boolean };
export type Guidance = {
  next: LessonLink | null;
  goal: Goal | null;
  ready: number;
  path: string[];
};
export type Summary = Omit<Guidance, 'path'> & {
  treeId: string;
  courseId: string | null;
  treeType: 'official' | 'personal';
  title: string;
  total: number;
  completed: number;
  unresolved: number;
  timeZone?: string;
  lessons?: WeeklyLesson[];
  lastAt: string | null;
};
export type Reference = {
  courseId: string | null;
  treeId: string;
  treeTitle: string;
  nodeId: string;
  title: string;
};
export type Mistake = Reference & {
  questionId: string;
  prompt: string;
  failures: number;
  lastWrongAt: string;
  resolved: boolean;
  locked: boolean;
};
export type Overview = {
  generatedAt?: string;
  trees: Summary[];
  recent: (Reference & { at: string; completed: boolean })[];
  mistakes: Mistake[];
  saved: (Reference & {
    note: string;
    bookmarked: boolean;
    viewedAt: string;
  })[];
};
export type OpenTree = (
  course: CourseSummary,
  options?: {
    treeId?: string;
    nodeId?: string;
    questionId?: string;
    versions?: boolean;
    review?: boolean;
  },
) => void;
export const emptyOverview: Overview = {
  trees: [],
  recent: [],
  mistakes: [],
  saved: [],
};
export type Note = {
  note: string;
  bookmarked: boolean;
  revision: number;
  viewedAt: string;
};
