import type { Impact } from '../../lib/treeApi';
import type { QuestionInput } from '../assessment/types';

export type Kit = {
  key: string;
  title: string;
  description: string;
  language: string;
  version: string;
  author: string;
  provenance: string;
  lessons: number;
  questions: number;
  minutes: number;
};
export type Material = {
  key: string;
  week: number | null;
  minutes: number;
  objective: string;
  input: string;
  example: string;
  output: string;
  task: string;
  checks: string[];
  misconception: string;
  assets: string[];
  rubric: { label: string; points: number }[];
  type: 'self' | 'quiz';
};
export type Quiz = Required<QuestionInput> & {
  target: string;
  feedback: string[];
  reviewed: boolean;
};
export type Unit = Material & {
  title: string;
  description: string;
  requires: string[];
  locked: boolean;
  questions: Quiz[];
  mastery: 'unset' | 'keep' | 'retake';
};
export type CourseDocument = {
  syllabus: {
    weeks: number;
    weeklyMinutes: number;
    requiredTopics: string[];
    memo: string;
  };
  lessons: Unit[];
};
export type Issue = {
  level: 'warning' | 'error';
  code: string;
  key?: string;
  question?: number;
  detail?: string;
};
export type Design = {
  draftId: string | null;
  revision: number;
  baseRevision: number;
  liveRevision: number;
  updatedAt: string | null;
  document: CourseDocument;
  live: CourseDocument;
  inferred: { key: string; week: number }[];
  impact: Impact;
  issues: Issue[];
  changes: {
    key: string;
    title: string;
    kinds: string[];
    completions: number;
  }[];
};
export type OpenDesign = (
  courseId: string,
  key?: string,
  prompt?: string,
) => void;
export const stamp = (d: Design) => ({
  draftId: d.draftId,
  expectedRevision: d.revision,
  baseRevision: d.liveRevision,
});
