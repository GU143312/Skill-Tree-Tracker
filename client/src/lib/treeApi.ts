import type { AuthUser, CourseSummary } from '../types/app';
export type Point = { x: number; y: number };
export type NodeStatus = 'available' | 'mastered' | 'locked';
export type Lesson = {
  id: string;
  title: string;
  status: NodeStatus;
  unmet: string[];
  manualLocked: boolean;
  quizVersion: number;
  pendingVersion?: number | null;
  reviewedCount?: number;
  keepMastery?: boolean;
  editRevision: number;
  positionRevision: number;
  questionCount: number;
  completedAt: string | null;
  metadata: {
    lesson?: import('../features/design/types').Material;
    week?: number | null;
    lessonOrder?: number;
    position?: Point;
    subtitle?: string;
    description?: string;
    sourceNodeId?: string;
  };
};
export type Dependency = {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
};
export type Graph = {
  studio?: boolean;
  guidance?: import('../features/learning/types').Guidance;
  id: string;
  title: string;
  revision: number;
  accessMode: 'readonly' | 'editable';
  treeType: 'official' | 'personal';
  nodes: Lesson[];
  edges: Dependency[];
  ownerUserId: string;
};
export type Impact = {
  lastPublishedLesson?: boolean;
  impactToken: string;
  mayHideStudyData: boolean;
  revision: number;
  nodes: number;
  questions: number;
  attempts: number;
  completions: number;
};
export type WorkspaceProps = {
  apiBaseUrl: string;
  collabUrl: string;
  token: string;
  user: AuthUser;
  course: CourseSummary;
  treeId: string;
  treeLabel: string;
  initialAccessMode: 'readonly' | 'editable';
  initialNodeId?: string;
  initialQuestionId?: string;
  showVersions?: boolean;
  review?: boolean;
  onBack: () => void;
  onDesign?: (key?: string) => void;
  onAuthError: (message: string) => void;
};
export const positionOf = (node: Lesson, index: number): Point =>
  node.metadata.position ?? {
    x: 100 + (index % 3) * 340,
    y: 100 + Math.floor(index / 3) * 230,
  };
