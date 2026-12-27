export type QuestionDifficulty = 'easy' | 'medium' | 'hard';
export type AssessmentLanguage = 'en' | 'zh';
export type SkillTreeDifficulty = 'beginner' | 'intermediate' | 'advanced';

export type QuestionStatus = 'draft' | 'approved';
export type AssessmentGenerationMode =
  | 'ai'
  | 'mock'
  | 'manual-fallback'
  | 'manual';
export type SkillTreeGenerationMode = 'ai' | 'mock';
export type SkillTreeNodeStatus = 'locked' | 'available' | 'mastered';

export interface AssessmentQuestion {
  choiceFeedback?: string[];
  target?: string;
  needsReview?: boolean;
  id: string;
  nodeId: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  hint?: string;
  explanation?: string;
  version?: number;
  pending?: boolean;
  difficulty: QuestionDifficulty;
  status: QuestionStatus;
  createdBy: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt: string;
  generationMode: AssessmentGenerationMode;
}

export interface AssessmentGenerationResult {
  batchState?: 'pending' | 'published';
  requestedCount?: number;
  actualCount?: number;
  nodeId: string;
  questions: AssessmentQuestion[];
  generationMode: AssessmentGenerationMode;
  warning?: string;
}

export type AttemptStatus = 'passed' | 'failed';

export interface AssessmentAnswerResult {
  choiceFeedback?: string[];
  isCorrect: boolean;
  correctOptionIndex?: number;
  nextAction: 'unlock' | 'scaffold' | 'retry';
  nodeStatus: SkillTreeNodeStatus;
  unlockedNodeIds: string[];
  scaffoldQuestions: AssessmentQuestion[];
  attemptId: string | null;
  preview?: boolean;
  hint?: string;
  explanation?: string;
  practice?: boolean;
}

export interface AssessmentAttempt {
  id: string;
  nodeId: string;
  userId: string;
  questionId: string;
  selectedOptionIndex: number;
  isCorrect: boolean;
  status: AttemptStatus;
  createdAt: string;
}

export interface SkillTreeDraftNode {
  id: string;
  title: string;
  description: string;
}

export interface SkillTreeDraftEdge {
  sourceId: string;
  targetId: string;
}

export interface SkillTreeDraft {
  id: string;
  topic: string;
  difficulty: SkillTreeDifficulty;
  durationWeeks: number;
  createdBy: string;
  nodes: SkillTreeDraftNode[];
  edges: SkillTreeDraftEdge[];
  generationMode: SkillTreeGenerationMode;
  warning?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SkillTreeGenerationResult {
  id: string;
  topic: string;
  difficulty: SkillTreeDifficulty;
  durationWeeks: number;
  nodes: SkillTreeDraftNode[];
  edges: SkillTreeDraftEdge[];
  generationMode: SkillTreeGenerationMode;
  warning?: string;
}
