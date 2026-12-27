export type T = (zh: string, en: string) => string;
export type Brief = {
  basis: string;
  validRows: string;
  regions: { name: string; amount: string }[];
  explanation: string;
  conclusion: string;
};
export type Target = { nodeId: string; taskKey: string };
export type Spec = {
  title: string;
  task: string;
  checks: string[];
  rubric: { label: string; points: number; inClass: boolean }[];
};
export type Task = Target & { spec: Spec; enabled: boolean };
export type Draft = Target & {
  content: Brief;
  spec: Spec;
  revision: number;
  updatedAt: string;
};
export type Receipt = Target & {
  id: string;
  draftRevision: number;
  version: number;
  submittedAt: string;
};
export type Outcome = 'revise' | 'approved';
export type Review = {
  outcome: Outcome;
  scores: number[];
  feedback: string;
  checkedInClass: boolean;
  reviewedAt: string;
  total: number;
};
export type Submitted = Receipt & {
  content: Brief;
  spec: Spec;
  review: Review | null;
  totalCents: number;
};
export type Mine = {
  task: Task | null;
  locked: boolean;
  drafts: Draft[];
  versions: Submitted[];
};
export type Learner = {
  code: string;
  displayName: string;
  groupId: string | null;
  groupName: string | null;
  enrolled: boolean;
};
export type QueueItem = {
  id: string;
  taskKey: string;
  version: number;
  submittedAt: string;
  current: boolean;
  person: Learner;
  status: 'pending' | Outcome;
  reviewedAt: string | null;
  total: number | null;
};
export type Queue = {
  groups: { id: string; name: string }[];
  items: QueueItem[];
  task: Task | null;
};
export type History = {
  person: Learner;
  canReview: boolean;
  versions: Submitted[];
};
