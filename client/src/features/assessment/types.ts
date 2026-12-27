import type { NodeStatus } from '../../lib/treeApi';
export type SelectedNode = {
  id: string;
  label: string;
  subtitle?: string;
  description?: string;
  status?: NodeStatus;
  quizVersion?: number;
  pendingVersion?: number | null;
  reviewedCount?: number;
  keepMastery?: boolean;
  questionCount?: number;
};
export type QuestionInput = {
  prompt: string;
  hint?: string;
  explanation?: string;
  options: string[];
  correctOptionIndex: number;
  difficulty: 'easy' | 'medium' | 'hard';
};
export type Question = Omit<QuestionInput, 'correctOptionIndex'> & {
  choiceFeedback?: string[];
  needsReview?: boolean;
  target?: string;
  id: string;
  nodeId: string;
  correctOptionIndex?: number;
  status: 'approved' | 'draft';
  version?: number;
  generationMode: 'ai' | 'mock' | 'manual-fallback' | 'manual';
  pending?: boolean;
  passed?: boolean;
  retry?: boolean;
  updatedAt?: string;
  attempts?: number;
  active?: boolean;
};
export type Answer = {
  choiceFeedback?: string[];
  isCorrect: boolean;
  nodeStatus: NodeStatus;
  nextAction: 'retry' | 'unlock';
  unlockedNodeIds: string[];
  preview?: boolean;
  hint?: string;
  explanation?: string;
  practice?: boolean;
};
