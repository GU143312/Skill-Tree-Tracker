import { createContext, useContext } from 'react';
import type { Material } from '../design/types';
// This provider lives for exactly one signed-in learner and tree. Never put
// unpublished work on the collaboration channel or in shared browser storage.
export const taskIdentity = (m: Material) =>
  JSON.stringify([m.task, m.checks, m.rubric.map((r) => [r.label, r.points])]);
type LocalNote = {
  kind: 'note';
  nodeId: string;
  title: string;
  value: string;
  revision: number;
};
type LocalCheck = {
  kind: 'check';
  nodeId: string;
  title: string;
  taskKey: string;
  task: string;
  checks: string[];
  rubric: Material['rubric'];
  checked: boolean[];
  scores: number[];
  revision: number;
};
export type Entry = LocalNote | LocalCheck;
export type StudyBuffer = {
  items: Entry[];
  put: (entry: Entry) => void;
  drop: (entry: Entry) => void;
  clear: () => void;
};
export const Context = createContext<StudyBuffer | null>(null);
export const usePrivateDrafts = () => useContext(Context);
export const matches = (a: Entry, b: Entry) =>
  a.nodeId === b.nodeId &&
  a.kind === b.kind &&
  (a.kind === 'note' || (b.kind === 'check' && a.taskKey === b.taskKey));
