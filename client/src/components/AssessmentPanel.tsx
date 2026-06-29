import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AuthUser } from '../types/app';
import { ApiError, buildAuthHeaders, fetchJson } from '../lib/api';

type SelectedNode = {
  id: string;
  label: string;
  subtitle?: string;
  description?: string;
  status?: string;
};

type AssessmentGenerationMode = 'ai' | 'mock' | 'manual-fallback' | 'manual';
type QuestionDifficulty = 'easy' | 'medium' | 'hard';
type SkillTreeDifficulty = 'beginner' | 'intermediate' | 'advanced';
type NodeStatus = 'locked' | 'available' | 'mastered';

type AssessmentQuestion = {
  id: string;
  nodeId: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  difficulty: QuestionDifficulty;
  status: 'draft' | 'approved';
  createdBy: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt: string;
  generationMode: AssessmentGenerationMode;
};

type AssessmentGenerationResult = {
  nodeId: string;
  questions: AssessmentQuestion[];
  generationMode: AssessmentGenerationMode;
  warning?: string;
};

type AnswerFeedbackTone = 'success' | 'error' | 'info';

type AssessmentAnswerResult = {
  isCorrect: boolean;
  correctOptionIndex: number;
  nextAction: 'unlock' | 'scaffold' | 'retry';
  nodeStatus: NodeStatus;
  unlockedNodeIds: string[];
  scaffoldQuestions: AssessmentQuestion[];
  attemptId: string;
};

type SkillTreeDraft = {
  id: string;
  topic: string;
  difficulty: SkillTreeDifficulty;
  durationWeeks: number;
  createdBy: string;
  nodes: Array<{ id: string; title: string; description: string }>;
  edges: Array<{ sourceId: string; targetId: string }>;
  generationMode: 'ai' | 'mock';
  warning?: string;
  createdAt: string;
  updatedAt: string;
};

type ManualQuestionForm = {
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  difficulty: QuestionDifficulty;
};

type DraftNumberInput = number | '';

type SkillTreeDraftForm = {
  topic: string;
  difficulty: SkillTreeDifficulty;
  durationWeeks: DraftNumberInput;
  targetNodeCount: DraftNumberInput;
  targetEdgeCount: DraftNumberInput;
  extraConstraints: string;
};

type Props = {
  apiBaseUrl: string;
  authToken: string;
  currentUser: AuthUser;
  node: SelectedNode | null;
  onAssessmentApplied?: (payload: {
    nodeId: string;
    nodeStatus: NodeStatus;
    unlockedNodeIds: string[];
  }) => void;
  onApplyDraft?: (draft: SkillTreeDraft) => void | Promise<void>;
  onAuthError?: (message: string) => void;
};

const shellCardStyle: CSSProperties = {
  marginTop: '20px',
  padding: '18px',
  borderRadius: '22px',
  border: '1px solid #dce5de',
  background: 'rgba(252, 253, 250, 0.92)',
  boxShadow: '0 12px 28px rgba(92, 108, 131, 0.08)',
  backdropFilter: 'blur(4px)',
};

const sectionCardStyle: CSSProperties = {
  borderRadius: '16px',
  border: '1px solid #e1e9e3',
  background: '#f8fbf8',
  padding: '14px',
};

const inputBaseStyle: CSSProperties = {
  width: '100%',
  borderRadius: '12px',
  border: '1px solid #cfddd4',
  padding: '10px 12px',
  fontFamily: 'inherit',
  color: '#4e645c',
  background: '#fdfefd',
  boxSizing: 'border-box',
};

function getModeBadgeStyle(mode: AssessmentGenerationMode): CSSProperties {
  if (mode === 'ai') {
    return {
      border: '1px solid #cce1d3',
      background: '#edf6f0',
      color: '#537564',
    };
  }

  if (mode === 'mock') {
    return {
      border: '1px solid #d9e4dc',
      background: '#f0f5f1',
      color: '#6f8679',
    };
  }

  if (mode === 'manual') {
    return {
      border: '1px solid #cfdae3',
      background: '#eef3f7',
      color: '#61788a',
    };
  }

  return {
    border: '1px solid #e6d8bf',
    background: '#faf4e8',
    color: '#997351',
  };
}

function getCalloutStyle(
  tone: 'info' | 'warning' | 'error' | 'success',
): CSSProperties {
  if (tone === 'warning') {
    return {
      border: '1px solid #ebd7b8',
      background: '#fbf5ea',
      color: '#8f6a50',
    };
  }

  if (tone === 'error') {
    return {
      border: '1px solid #e6c0c5',
      background: '#fcf4f4',
      color: '#b95d66',
    };
  }

  if (tone === 'success') {
    return {
      border: '1px solid #cde1d2',
      background: '#eff7f2',
      color: '#587765',
    };
  }

  return {
    border: '1px solid #dce6df',
    background: '#f4f8f5',
    color: '#6d8378',
  };
}

function getQuestionCardStyle(
  tone: AnswerFeedbackTone | undefined,
): CSSProperties {
  if (tone === 'error') {
    return {
      border: '1px solid #e5c1c5',
      background: '#fcf4f4',
      boxShadow: '0 8px 18px rgba(185, 93, 102, 0.06)',
    };
  }

  if (tone === 'success') {
    return {
      border: '1px solid #cfe3d4',
      background: '#f2f8f4',
      boxShadow: '0 8px 18px rgba(86, 124, 102, 0.06)',
    };
  }

  return {
    border: '1px solid #dce5de',
    background: '#ffffff',
    boxShadow: '0 8px 18px rgba(92, 108, 131, 0.05)',
  };
}

function getPrimaryButtonStyle(disabled: boolean): CSSProperties {
  return {
    width: '100%',
    padding: '11px 14px',
    borderRadius: '12px',
    border: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
    background: disabled ? '#c7d4cb' : '#88a89e',
    color: '#ffffff',
    fontWeight: 700,
    boxShadow: disabled ? 'none' : '0 10px 20px rgba(94, 128, 111, 0.16)',
  };
}

function getSecondaryButtonStyle(disabled: boolean): CSSProperties {
  return {
    width: '100%',
    padding: '11px 14px',
    borderRadius: '12px',
    border: '1px solid #d7e0d9',
    cursor: disabled ? 'not-allowed' : 'pointer',
    background: disabled ? '#f3f6f3' : '#f9fbf9',
    color: disabled ? '#9bad9f' : '#5f7669',
    fontWeight: 700,
  };
}

function getStatusPillStyle(status: 'draft' | 'approved'): CSSProperties {
  return status === 'approved'
    ? {
        border: '1px solid #cce1d3',
        background: '#edf6f0',
        color: '#567c66',
      }
    : {
        border: '1px solid #ead9bc',
        background: '#fbf4e8',
        color: '#9a6f4f',
      };
}

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function parseLooseDraftInteger(value: string, max: number): DraftNumberInput {
  if (value.trim() === '') return '';
  const parsedValue = Number(value);
  if (!Number.isFinite(parsedValue)) return '';
  return Math.min(max, Math.max(0, Math.round(parsedValue)));
}

function buildInitialManualForm(node: SelectedNode | null): ManualQuestionForm {
  const topic = node?.label || '当前节点';

  return {
    prompt: `关于「${topic}」的核心概念，哪一项最准确？`,
    options: [
      `正确理解 ${topic} 的基础知识`,
      '与当前主题无关的内容',
      '只关注界面颜色，不学习逻辑',
      '直接跳过本节点',
    ],
    correctOptionIndex: 0,
    difficulty: 'medium',
  };
}

function buildManualForms(
  node: SelectedNode | null,
  count: number,
): ManualQuestionForm[] {
  return Array.from({ length: count }, () => buildInitialManualForm(node));
}

function resizeManualForms(
  currentForms: ManualQuestionForm[],
  targetCount: number,
  node: SelectedNode | null,
): ManualQuestionForm[] {
  if (currentForms.length === targetCount) return currentForms;
  if (currentForms.length > targetCount) {
    return currentForms.slice(0, targetCount);
  }

  const nextForms = [...currentForms];
  while (nextForms.length < targetCount) {
    nextForms.push(buildInitialManualForm(node));
  }
  return nextForms;
}

function AssessmentPanel({
  apiBaseUrl,
  authToken,
  currentUser,
  node,
  onAssessmentApplied,
  onApplyDraft,
  onAuthError,
}: Props) {
  const [status, setStatus] = useState<
    'idle' | 'loading' | 'ready' | 'submitting' | 'error'
  >('idle');
  const [generationMode, setGenerationMode] =
    useState<AssessmentGenerationMode | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<AssessmentQuestion[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>(
    {},
  );
  const [answerMessages, setAnswerMessages] = useState<Record<string, string>>(
    {},
  );
  const [answerFeedbackTones, setAnswerFeedbackTones] = useState<
    Record<string, AnswerFeedbackTone>
  >({});
  const [questionCount, setQuestionCount] = useState(3);
  const [fallbackCount, setFallbackCount] = useState(1);
  const fallbackCountRef = useRef(fallbackCount);
  const [approvingQuestionId, setApprovingQuestionId] = useState<string | null>(
    null,
  );
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [showManualEditor, setShowManualEditor] = useState(false);
  const [manualForms, setManualForms] = useState<ManualQuestionForm[]>(
    buildManualForms(null, 1),
  );
  const [draftStatus, setDraftStatus] = useState<
    'idle' | 'loading' | 'ready' | 'error'
  >('idle');
  const [draftWarning, setDraftWarning] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draft, setDraft] = useState<SkillTreeDraft | null>(null);
  const [draftForm, setDraftForm] = useState<SkillTreeDraftForm>({
    topic: 'Introduction to Data Science',
    difficulty: 'beginner' as SkillTreeDifficulty,
    durationWeeks: 1,
    targetNodeCount: 1,
    targetEdgeCount: 1,
    extraConstraints:
      'Focus on core topics, keep the graph acyclic, and avoid advanced machine learning topics.',
  });
  const isTeacher = currentUser.role === 'teacher';
  const isStudent = currentUser.role === 'student';
  const canGenerateSkillTreeDraft = currentUser.role === 'teacher';
  const isStudentLockedOut = isStudent && node?.status !== 'available';
  const visibleQuestions = isTeacher
    ? questions
    : questions.filter((question) => question.status === 'approved');
  const fallbackReadyQuestionCount = questions.filter(
    (question) =>
      question.generationMode === 'manual' ||
      question.generationMode === 'manual-fallback',
  ).length;
  const teacherChecklistWarnings: string[] = [];

  if (
    isTeacher &&
    node &&
    status !== 'loading' &&
    status !== 'submitting' &&
    draftStatus !== 'loading'
  ) {
    if (questions.length === 0) {
      teacherChecklistWarnings.push(
        '该节点尚未生成题目，学生端将无法开始作答。',
      );
    }

    if (fallbackReadyQuestionCount < fallbackCount) {
      teacherChecklistWarnings.push(
        `该节点备用题仅 ${fallbackReadyQuestionCount} 道，建议至少准备 ${fallbackCount} 道以应对 AI 失败。`,
      );
    }
  }

  useEffect(() => {
    fallbackCountRef.current = fallbackCount;
  }, [fallbackCount]);

  useEffect(() => {
    setStatus('idle');
    setGenerationMode(null);
    setWarning(null);
    setError(null);
    setQuestions([]);
    setSelectedAnswers({});
    setAnswerMessages({});
    setAnswerFeedbackTones({});
    setShowManualEditor(false);
    setManualForms(buildManualForms(node, fallbackCountRef.current));
    setDraft(null);
    setDraftWarning(null);
    setDraftError(null);
    setDraftStatus('idle');
  }, [node]);

  useEffect(() => {
    setManualForms((current) =>
      resizeManualForms(current, fallbackCount, node),
    );
  }, [fallbackCount, node]);

  useEffect(() => {
    if (!node) return;

    let cancelled = false;

    const loadQuestions = async () => {
      try {
        const existingQuestions = await fetchJson<AssessmentQuestion[]>(
          `${apiBaseUrl}/nodes/${node.id}/assessments`,
          {
            headers: buildAuthHeaders(authToken),
          },
        );
        if (cancelled) return;

        setQuestions(existingQuestions);
        setGenerationMode(
          existingQuestions[0]?.generationMode ??
            (existingQuestions.length > 0 ? 'mock' : null),
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          onAuthError?.('登录状态已失效，请重新登录。');
        }
        if (!cancelled) {
          setQuestions([]);
        }
      }
    };

    void loadQuestions();

    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, authToken, node, onAuthError]);

  const generateAssessment = async () => {
    if (!node) return;

    setStatus('loading');
    setError(null);
    setWarning(null);
    setAnswerMessages({});
    setAnswerFeedbackTones({});

    try {
      const result = await fetchJson<AssessmentGenerationResult>(
        `${apiBaseUrl}/nodes/${node.id}/assessments/generate`,
        {
          method: 'POST',
          headers: buildAuthHeaders(authToken, {
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({
            nodeTitle: node.label,
            nodeDescription: node.description,
            difficulty: 'medium',
            count: questionCount,
            fallbackCount,
            createdBy: currentUser.userId,
            language: 'zh',
          }),
        },
      );
      setGenerationMode(result.generationMode);
      setWarning(result.warning ?? null);
      setQuestions(result.questions);
      setSelectedAnswers({});
      setStatus('ready');

      if (result.generationMode === 'manual-fallback') {
        setManualForms(buildManualForms(node, fallbackCount));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthError?.('登录状态已失效，请重新登录。');
      }
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
    }
  };

  const regenerateAssessment = async () => {
    if (!node) return;

    setIsRegenerating(true);
    setStatus('loading');
    setError(null);
    setWarning(null);
    setAnswerMessages({});
    setAnswerFeedbackTones({});

    try {
      const result = await fetchJson<AssessmentGenerationResult>(
        `${apiBaseUrl}/nodes/${node.id}/assessments/regenerate`,
        {
          method: 'POST',
          headers: buildAuthHeaders(authToken, {
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({
            nodeTitle: node.label,
            nodeDescription: node.description,
            difficulty: 'medium',
            count: questionCount,
            fallbackCount,
            createdBy: currentUser.userId,
            language: 'zh',
          }),
        },
      );
      setGenerationMode(result.generationMode);
      setWarning(
        result.warning ??
          '题目已重置并重新生成，请按需重新审批后再让学生作答。',
      );
      setQuestions(result.questions);
      setSelectedAnswers({});
      setStatus('ready');
      setAnswerFeedbackTones({});
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthError?.('登录状态已失效，请重新登录。');
      }
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
    } finally {
      setIsRegenerating(false);
    }
  };

  const submitAnswer = async (question: AssessmentQuestion) => {
    if (!node) return;
    if (isStudentLockedOut) {
      setAnswerMessages((current) => ({
        ...current,
        [question.id]: '该节点当前不可作答，请先完成前置节点。',
      }));
      setAnswerFeedbackTones((current) => ({
        ...current,
        [question.id]: 'error',
      }));
      return;
    }
    if (question.status !== 'approved') {
      setAnswerMessages((current) => ({
        ...current,
        [question.id]: '题目待教师审批，暂不可作答。',
      }));
      setAnswerFeedbackTones((current) => ({
        ...current,
        [question.id]: 'error',
      }));
      return;
    }

    const selectedOptionIndex = selectedAnswers[question.id];
    if (selectedOptionIndex === undefined) {
      setAnswerMessages((current) => ({
        ...current,
        [question.id]: '先选择一个选项再提交。',
      }));
      setAnswerFeedbackTones((current) => ({
        ...current,
        [question.id]: 'info',
      }));
      return;
    }

    setStatus('submitting');
    setError(null);

    try {
      const result = await fetchJson<AssessmentAnswerResult>(
        `${apiBaseUrl}/nodes/${node?.id}/assessments/answer`,
        {
          method: 'POST',
          headers: buildAuthHeaders(authToken, {
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({
            questionId: question.id,
            selectedOptionIndex,
            userId: currentUser.userId,
          }),
        },
      );
      setAnswerMessages((current) => ({
        ...current,
        [question.id]: result.isCorrect
          ? `回答正确，下一步动作: ${result.nextAction}`
          : `回答不正确，下一步动作: ${result.nextAction}`,
      }));
      setAnswerFeedbackTones((current) => ({
        ...current,
        [question.id]: result.isCorrect ? 'success' : 'error',
      }));

      if (result.scaffoldQuestions.length > 0) {
        setQuestions((current) => [...current, ...result.scaffoldQuestions]);
      }

      if (result.isCorrect && onAssessmentApplied && node) {
        onAssessmentApplied({
          nodeId: node.id,
          nodeStatus: result.nodeStatus,
          unlockedNodeIds: result.unlockedNodeIds,
        });
      }

      setStatus('ready');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthError?.('登录状态已失效，请重新登录。');
      }
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
    }
  };

  const submitManualQuestion = async () => {
    if (!node) return;

    setStatus('submitting');
    setError(null);

    try {
      const createdQuestions = await Promise.all(
        manualForms.map((manualForm) =>
          fetchJson<AssessmentQuestion>(
            `${apiBaseUrl}/nodes/${node.id}/assessments/manual`,
            {
              method: 'POST',
              headers: buildAuthHeaders(authToken, {
                'Content-Type': 'application/json',
              }),
              body: JSON.stringify({
                ...manualForm,
                createdBy: currentUser.userId,
              }),
            },
          ),
        ),
      );
      setQuestions((current) => [...createdQuestions, ...current]);
      setGenerationMode('manual');
      setWarning(`已保存 ${createdQuestions.length} 道手动题目。`);
      setStatus('ready');
      setShowManualEditor(false);
      for (const createdQuestion of createdQuestions) {
        setAnswerMessages((current) => ({
          ...current,
          [createdQuestion.id]: '已创建手动题目。',
        }));
        setAnswerFeedbackTones((current) => ({
          ...current,
          [createdQuestion.id]: 'info',
        }));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthError?.('登录状态已失效，请重新登录。');
      }
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
    }
  };

  const approveQuestion = async (questionId: string) => {
    if (!node) return;

    setApprovingQuestionId(questionId);
    setError(null);

    try {
      const approvedQuestion = await fetchJson<AssessmentQuestion>(
        `${apiBaseUrl}/nodes/${node.id}/assessments/${questionId}/approve`,
        {
          method: 'POST',
          headers: buildAuthHeaders(authToken, {
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({}),
        },
      );

      setQuestions((current) =>
        current.map((question) =>
          question.id === approvedQuestion.id ? approvedQuestion : question,
        ),
      );
      setAnswerMessages((current) => ({
        ...current,
        [questionId]: '题目已审批，可正常作答。',
      }));
      setAnswerFeedbackTones((current) => ({
        ...current,
        [questionId]: 'success',
      }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthError?.('登录状态已失效，请重新登录。');
      }
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setApprovingQuestionId(null);
    }
  };

  const generateSkillTreeDraft = async () => {
    setDraftError(null);
    setDraftWarning(null);

    const durationWeeks =
      typeof draftForm.durationWeeks === 'number' ? draftForm.durationWeeks : 0;
    const targetNodeCount =
      typeof draftForm.targetNodeCount === 'number' ? draftForm.targetNodeCount : 0;
    const targetEdgeCount =
      typeof draftForm.targetEdgeCount === 'number' ? draftForm.targetEdgeCount : 0;

    if (durationWeeks < 1) {
      setDraftStatus('error');
      setDraftError('课程周期必须填写 1-52 之间的数字。');
      return;
    }

    if (targetNodeCount < 1) {
      setDraftStatus('error');
      setDraftError('目标节点数必须填写 1-30 之间的数字。');
      return;
    }

    if (targetEdgeCount < 1) {
      setDraftStatus('error');
      setDraftError('目标依赖边数必须填写 1-60 之间的数字。');
      return;
    }

    setDraftStatus('loading');

    try {
      const result = await fetchJson<SkillTreeDraft>(`${apiBaseUrl}/skill-trees/generate`, {
        method: 'POST',
        headers: buildAuthHeaders(authToken, {
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          ...draftForm,
          durationWeeks,
          targetNodeCount,
          targetEdgeCount,
          createdBy: currentUser.userId,
        }),
      });
      setDraft(result);
      setDraftStatus('ready');
      setDraftWarning(result.warning ?? null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthError?.('登录状态已失效，请重新登录。');
      }
      setDraftError(err instanceof Error ? err.message : String(err));
      setDraftStatus('error');
    }
  };

  const updateManualOption = (
    formIndex: number,
    optionIndex: number,
    value: string,
  ) => {
    setManualForms((current) => {
      const nextForms = [...current];
      const targetForm = nextForms[formIndex];
      if (!targetForm) return current;
      const nextOptions = [...targetForm.options];
      nextOptions[optionIndex] = value;
      nextForms[formIndex] = {
        ...targetForm,
        options: nextOptions,
      };
      return nextForms;
    });
  };

  return (
    <div style={shellCardStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 700, color: '#43574f' }}>
            Assessment
          </div>
          <div style={{ marginTop: 4, fontSize: 12, color: '#7a8f84', lineHeight: 1.5 }}>
            {node ? `当前节点: ${node.label}` : '先点击一个节点，再生成题目。'}
          </div>
        </div>
        {generationMode && (
          <span
            style={{
              alignSelf: 'flex-start',
              borderRadius: 999,
              padding: '6px 10px',
              fontSize: 12,
              fontWeight: 700,
              ...getModeBadgeStyle(generationMode),
            }}
          >
            {generationMode}
          </span>
        )}
      </div>

      {isTeacher && (
        <div style={{ ...sectionCardStyle, marginTop: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#7a8f84', marginBottom: 10 }}>
            题目生成操作
          </div>
          <div style={{ display: 'grid', gap: 10 }}>
            <button
              onClick={generateAssessment}
              disabled={!node || status === 'loading' || status === 'submitting'}
              style={getPrimaryButtonStyle(
                !node || status === 'loading' || status === 'submitting',
              )}
            >
              {status === 'loading' ? '生成中...' : '生成题目'}
            </button>
            <button
              onClick={regenerateAssessment}
              disabled={!node || status === 'loading' || status === 'submitting'}
              style={getSecondaryButtonStyle(
                !node || status === 'loading' || status === 'submitting',
              )}
            >
              {isRegenerating ? '重置并生成中...' : '重新生成题目（重置）'}
            </button>
          </div>
        </div>
      )}

      {isTeacher && node && (
        <div style={{ ...sectionCardStyle, marginTop: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#7a8f84', marginBottom: 12 }}>
            生成参数
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 12,
            }}
          >
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, color: '#6d8378', fontWeight: 600 }}>
                AI生成题目数量
              </span>
              <input
                id="question-count-input"
                type="number"
                min={1}
                max={10}
                value={questionCount}
                onChange={(event) =>
                  setQuestionCount(clampInteger(Number(event.target.value), 1, 10))
                }
                style={inputBaseStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, color: '#6d8378', fontWeight: 600 }}>
                AI失败备用题数量
              </span>
              <input
                id="scaffold-count-input"
                type="number"
                min={1}
                max={10}
                value={fallbackCount}
                onChange={(event) =>
                  setFallbackCount(clampInteger(Number(event.target.value), 1, 10))
                }
                style={inputBaseStyle}
              />
            </label>
          </div>
        </div>
      )}

      {isTeacher && node && teacherChecklistWarnings.length > 0 && (
        <div
          style={{
            marginTop: 14,
            padding: '12px 14px',
            borderRadius: 14,
            lineHeight: 1.55,
            fontSize: 13,
            ...getCalloutStyle('warning'),
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 6 }}>教师端提醒</div>
          {teacherChecklistWarnings.map((item) => (
            <div key={item}>- {item}</div>
          ))}
        </div>
      )}

      {isTeacher && (
        <label
          style={{
            marginTop: 14,
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            color: node ? '#4f655d' : '#afbeb5',
            cursor: node ? 'pointer' : 'not-allowed',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <input
            type="checkbox"
            checked={showManualEditor || generationMode === 'manual-fallback'}
            disabled={!node || generationMode === 'manual-fallback'}
            onChange={(event) => setShowManualEditor(event.target.checked)}
          />
          老师手动编辑题目
        </label>
      )}

      {isStudentLockedOut && (
        <div
          style={{
            marginTop: 14,
            padding: '12px 14px',
            borderRadius: 14,
            fontSize: 13,
            lineHeight: 1.55,
            ...getCalloutStyle('info'),
          }}
        >
          {node?.status === 'mastered'
            ? '该节点已掌握，无需重复作答。'
            : '该节点尚未解锁。请先完成前置节点后再作答。'}
        </div>
      )}

      {warning && (
        <div
          style={{
            marginTop: 14,
            padding: '12px 14px',
            borderRadius: 14,
            fontSize: 13,
            lineHeight: 1.55,
            ...getCalloutStyle('warning'),
          }}
        >
          {warning}
        </div>
      )}

      {error && (
        <div
          style={{
            marginTop: 14,
            padding: '12px 14px',
            borderRadius: 14,
            fontSize: 13,
            lineHeight: 1.55,
            ...getCalloutStyle('error'),
          }}
        >
          {error}
        </div>
      )}

      {!isTeacher && !isStudentLockedOut && visibleQuestions.length === 0 && (
        <div
          style={{
            marginTop: 14,
            padding: '12px 14px',
            borderRadius: 14,
            fontSize: 13,
            lineHeight: 1.55,
            ...getCalloutStyle('info'),
          }}
        >
          当前节点暂无可作答题目，请老师先生成并审批题目。
        </div>
      )}

      {visibleQuestions.length > 0 && !isStudentLockedOut && (
        <div style={{ marginTop: 18, display: 'grid', gap: 14 }}>
          {visibleQuestions.map((question, index) => (
            <div
              key={question.id}
              style={{
                padding: 16,
                borderRadius: 16,
                ...getQuestionCardStyle(answerFeedbackTones[question.id]),
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 12,
                  alignItems: 'flex-start',
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#43574f' }}>
                    第 {index + 1} 题
                  </div>
                  <div style={{ marginTop: 8, fontSize: 14, color: '#4f655d', lineHeight: 1.65 }}>
                    {question.prompt}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, color: '#7f9689' }}>
                    {question.difficulty}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      borderRadius: 999,
                      padding: '4px 8px',
                      fontWeight: 700,
                      ...getStatusPillStyle(question.status),
                    }}
                  >
                    {question.status}
                  </span>
                </div>
              </div>

              <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                {question.options.map((option, optionIndex) => {
                  const isSelected = selectedAnswers[question.id] === optionIndex;
                  return (
                    <label
                      key={`${question.id}-${optionIndex}`}
                      style={{
                        display: 'flex',
                        gap: 10,
                        alignItems: 'flex-start',
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: isSelected ? '1px solid #a8c8b4' : '1px solid #dde6df',
                        cursor: 'pointer',
                        background: isSelected ? '#edf6f0' : '#f8fbf8',
                      }}
                    >
                      <input
                        type="radio"
                        name={question.id}
                        checked={isSelected}
                        onChange={() =>
                          setSelectedAnswers((current) => ({
                            ...current,
                            [question.id]: optionIndex,
                          }))
                        }
                      />
                      <span style={{ fontSize: 13, color: '#4f655d', lineHeight: 1.55 }}>
                        {option}
                      </span>
                    </label>
                  );
                })}
              </div>

              <div
                style={{
                  marginTop: 12,
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 10,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <button
                  onClick={() => void submitAnswer(question)}
                  disabled={
                    status === 'submitting' ||
                    question.status !== 'approved' ||
                    isStudentLockedOut
                  }
                  style={{
                    width: 'auto',
                    minWidth: 108,
                    padding: '9px 14px',
                    borderRadius: 10,
                    border: 'none',
                    background:
                      question.status === 'approved' && !isStudentLockedOut
                        ? '#6e9b8e'
                        : '#afbeb5',
                    color: '#ffffff',
                    cursor:
                      status === 'submitting' ||
                      question.status !== 'approved' ||
                      isStudentLockedOut
                        ? 'not-allowed'
                        : 'pointer',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  提交答案
                </button>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {question.status === 'draft' && isTeacher && (
                    <button
                      onClick={() => void approveQuestion(question.id)}
                      disabled={approvingQuestionId === question.id}
                      style={{
                        padding: '9px 14px',
                        borderRadius: 10,
                        border: '1px solid #b9d0c2',
                        background: '#fbfdf9',
                        color: '#5f7a6a',
                        cursor:
                          approvingQuestionId === question.id
                            ? 'not-allowed'
                            : 'pointer',
                        fontSize: 13,
                        fontWeight: 700,
                      }}
                    >
                      {approvingQuestionId === question.id ? '审批中...' : '审批通过'}
                    </button>
                  )}
                  {question.status === 'draft' && currentUser.role !== 'teacher' && (
                    <span style={{ fontSize: 12, color: '#9a6f4f', fontWeight: 600 }}>
                      草稿题待教师审批
                    </span>
                  )}
                  {answerMessages[question.id] && (
                    <span
                      style={{
                        fontSize: 12,
                        color:
                          answerFeedbackTones[question.id] === 'error'
                            ? '#b95d66'
                            : answerFeedbackTones[question.id] === 'success'
                              ? '#567c66'
                              : '#6d8378',
                        fontWeight:
                          answerFeedbackTones[question.id] === 'error' ? 700 : 600,
                      }}
                    >
                      {answerMessages[question.id]}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {isTeacher &&
        (showManualEditor || generationMode === 'manual-fallback') &&
        node && (
          <div style={{ ...sectionCardStyle, marginTop: 18 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#43574f' }}>
              手动出题
            </div>
            <div style={{ marginTop: 6, fontSize: 12, color: '#7a8f84' }}>
              在这里补充人工题目，保证节点即使 AI 失败也能继续推进。
            </div>
            <div style={{ marginTop: 12, display: 'grid', gap: 12 }}>
              {manualForms.map((manualForm, formIndex) => (
                <div
                  key={`manual-form-${formIndex}`}
                  style={{
                    borderRadius: 14,
                    border: '1px solid #dce5de',
                    background: '#ffffff',
                    padding: '14px',
                    display: 'grid',
                    gap: 10,
                  }}
                >
                  <div style={{ fontSize: 12, color: '#6d8378', fontWeight: 700 }}>
                    手动题目 {formIndex + 1}
                  </div>
                  <textarea
                    aria-label="手动题目题干"
                    value={manualForm.prompt}
                    onChange={(event) =>
                      setManualForms((current) => {
                        const nextForms = [...current];
                        const targetForm = nextForms[formIndex];
                        if (!targetForm) return current;
                        nextForms[formIndex] = {
                          ...targetForm,
                          prompt: event.target.value,
                        };
                        return nextForms;
                      })
                    }
                    rows={3}
                    style={{ ...inputBaseStyle, resize: 'vertical' }}
                  />
                  {manualForm.options.map((option, optionIndex) => (
                    <input
                      key={`${formIndex}-${optionIndex}`}
                      value={option}
                      onChange={(event) =>
                        updateManualOption(formIndex, optionIndex, event.target.value)
                      }
                      style={inputBaseStyle}
                    />
                  ))}
                  <select
                    value={manualForm.correctOptionIndex}
                    onChange={(event) =>
                      setManualForms((current) => {
                        const nextForms = [...current];
                        const targetForm = nextForms[formIndex];
                        if (!targetForm) return current;
                        nextForms[formIndex] = {
                          ...targetForm,
                          correctOptionIndex: Number(event.target.value),
                        };
                        return nextForms;
                      })
                    }
                    style={inputBaseStyle}
                  >
                    <option value={0}>正确答案 A</option>
                    <option value={1}>正确答案 B</option>
                    <option value={2}>正确答案 C</option>
                    <option value={3}>正确答案 D</option>
                  </select>
                </div>
              ))}

              <button
                onClick={() => void submitManualQuestion()}
                disabled={status === 'submitting'}
                style={{
                  ...getPrimaryButtonStyle(status === 'submitting'),
                  width: '100%',
                }}
              >
                保存手动题目
              </button>
            </div>
          </div>
        )}

      {canGenerateSkillTreeDraft && (
        <div style={{ ...sectionCardStyle, marginTop: 18, background: '#fbfdfb' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              alignItems: 'flex-start',
            }}
          >
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#43574f' }}>
                AI 生成课程大纲
              </div>
              <div style={{ marginTop: 4, fontSize: 12, color: '#7f9689', lineHeight: 1.5 }}>
                生成并保存一个课程 skill tree draft。
              </div>
            </div>
            {draft && (
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  borderRadius: 999,
                  padding: '6px 10px',
                  ...getModeBadgeStyle(draft.generationMode),
                }}
              >
                {draft.generationMode}
              </span>
            )}
          </div>

          <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
            <input
              value={draftForm.topic}
              onChange={(event) =>
                setDraftForm((current) => ({
                  ...current,
                  topic: event.target.value,
                }))
              }
              placeholder="Topic"
              style={inputBaseStyle}
            />
            <select
              value={draftForm.difficulty}
              onChange={(event) =>
                setDraftForm((current) => ({
                  ...current,
                  difficulty: event.target.value as SkillTreeDifficulty,
                }))
              }
              style={inputBaseStyle}
            >
              <option value="beginner">beginner</option>
              <option value="intermediate">intermediate</option>
              <option value="advanced">advanced</option>
            </select>
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#6d8378' }}>
                课程周期（周）
              </span>
              <input
                type="number"
                min={1}
                max={52}
                value={draftForm.durationWeeks}
                onChange={(event) =>
                  setDraftForm((current) => ({
                    ...current,
                    durationWeeks: parseLooseDraftInteger(event.target.value, 52),
                  }))
                }
                style={inputBaseStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#6d8378' }}>
                目标节点数（Nodes）
              </span>
              <input
                type="number"
                min={1}
                max={30}
                value={draftForm.targetNodeCount}
                onChange={(event) =>
                  setDraftForm((current) => ({
                    ...current,
                    targetNodeCount: parseLooseDraftInteger(event.target.value, 30),
                  }))
                }
                placeholder="Target node count"
                style={inputBaseStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#6d8378' }}>
                目标依赖边数（Edges）
              </span>
              <input
                type="number"
                min={0}
                max={60}
                value={draftForm.targetEdgeCount}
                onChange={(event) =>
                  setDraftForm((current) => ({
                    ...current,
                    targetEdgeCount: parseLooseDraftInteger(event.target.value, 60),
                  }))
                }
                placeholder="Target edge count"
                style={inputBaseStyle}
              />
            </label>
            <textarea
              value={draftForm.extraConstraints}
              onChange={(event) =>
                setDraftForm((current) => ({
                  ...current,
                  extraConstraints: event.target.value,
                }))
              }
              rows={3}
              style={{ ...inputBaseStyle, resize: 'vertical' }}
            />
            <button
              onClick={generateSkillTreeDraft}
              disabled={draftStatus === 'loading'}
              style={getPrimaryButtonStyle(draftStatus === 'loading')}
            >
              {draftStatus === 'loading' ? '生成中...' : '生成课程大纲'}
            </button>
          </div>

          {draftWarning && (
            <div
              style={{
                marginTop: 12,
                padding: '12px 14px',
                borderRadius: 14,
                fontSize: 13,
                lineHeight: 1.55,
                ...getCalloutStyle('warning'),
              }}
            >
              {draftWarning}
            </div>
          )}

          {draftError && (
            <div
              style={{
                marginTop: 12,
                padding: '12px 14px',
                borderRadius: 14,
                fontSize: 13,
                lineHeight: 1.55,
                ...getCalloutStyle('error'),
              }}
            >
              {draftError}
            </div>
          )}

          {draft && (
            <div
              style={{
                marginTop: 14,
                padding: '14px',
                borderRadius: 14,
                border: '1px solid #dce5de',
                background: '#f4f8f5',
                fontSize: 13,
                color: '#4f655d',
                lineHeight: 1.6,
              }}
            >
              <div>Topic: {draft.topic}</div>
              <div>Nodes: {draft.nodes.length}</div>
              <div>Edges: {draft.edges.length}</div>
              <button
                onClick={() => void onApplyDraft?.(draft)}
                style={{
                  ...getPrimaryButtonStyle(false),
                  marginTop: 12,
                }}
              >
                导入到画布
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default AssessmentPanel;