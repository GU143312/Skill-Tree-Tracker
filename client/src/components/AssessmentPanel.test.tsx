import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AssessmentPanel from './AssessmentPanel';

function buildDraftQuestion() {
  return {
    id: 'question-1',
    nodeId: 'node-1',
    prompt: 'When does useEffect run?',
    options: ['A', 'B', 'C', 'D'],
    correctOptionIndex: 2,
    difficulty: 'medium' as const,
    status: 'draft' as const,
    createdBy: 'teacher-1',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    generationMode: 'ai' as const,
  };
}

describe('AssessmentPanel approval flow', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('requires teacher approval before answer submission and supports approving draft questions', async () => {
    const draftQuestion = buildDraftQuestion();
    const approvedQuestion = {
      ...draftQuestion,
      status: 'approved' as const,
      approvedBy: 'teacher-1',
    };

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify([draftQuestion]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(approvedQuestion), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    render(
      <AssessmentPanel
        apiBaseUrl="http://127.0.0.1:3001"
        authToken="token"
        currentUser={{
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        }}
        node={{
          id: 'node-1',
          label: 'React Hooks',
          description: 'Hooks basics',
          status: 'available',
        }}
      />,
    );

    const approveButton = await screen.findByText('审批通过');
    expect(screen.queryByText('提交答案')).toBeNull();
    expect(screen.queryByText('试答（不计分）')).toBeNull();
    fireEvent.click(approveButton);

    await waitFor(() => {
      expect(screen.getByText('题目已审批，可正常作答。')).not.toBeNull();
    });

    const updatedSubmitButtons = screen.getAllByText('试答（不计分）');
    expect((updatedSubmitButtons[0] as HTMLButtonElement).disabled).toBe(false);
  });

  it('lets teachers open the manual question editor from the assessment panel', async () => {
    const createdQuestion = {
      ...buildDraftQuestion(),
      id: 'manual-question-1',
      status: 'approved',
      prompt: 'Teacher custom question',
      generationMode: 'manual' as const,
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([createdQuestion]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    render(
      <AssessmentPanel
        apiBaseUrl="http://127.0.0.1:3001"
        authToken="token"
        currentUser={{
          userId: 'teacher-1',
          email: 'teacher@example.com',
          displayName: 'Teacher',
          role: 'teacher',
        }}
        node={{
          id: 'node-1',
          label: 'React Hooks',
          description: 'Hooks basics',
          status: 'available',
        }}
      />,
    );

    const manualToggle = screen.getByLabelText('老师手动编辑题目');
    expect((manualToggle as HTMLInputElement).checked).toBe(false);

    fireEvent.click(manualToggle);
    expect(await screen.findByText('手动出题')).not.toBeNull();

    fireEvent.change(screen.getByLabelText('手动题目题干'), {
      target: { value: createdQuestion.prompt },
    });
    for (const choice of createdQuestion.options) {
      fireEvent.change(screen.getByLabelText('选项 ' + choice), {
        target: { value: choice },
      });
    }
    fireEvent.click(screen.getByText('保存手动题目'));

    await waitFor(() => {
      expect(screen.getByText(/Teacher custom question/)).not.toBeNull();
    });

    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://127.0.0.1:3001/nodes/node-1/assessments/manual/batch',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining(createdQuestion.prompt),
      }),
    );
  });

  it('keeps locked student nodes read-only and hides teacher editing controls', async () => {
    const approvedQuestion = {
      ...buildDraftQuestion(),
      status: 'approved' as const,
      approvedBy: 'teacher-1',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify([approvedQuestion]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AssessmentPanel
        apiBaseUrl="http://127.0.0.1:3001"
        authToken="token"
        currentUser={{
          userId: 'student-1',
          email: 'student@example.com',
          displayName: 'Student',
          role: 'student',
        }}
        node={{
          id: 'node-1',
          label: 'React Hooks',
          description: 'Hooks basics',
          status: 'locked',
        }}
      />,
    );

    expect(screen.queryByText('生成题目')).toBeNull();
    expect(screen.queryByLabelText('老师手动编辑题目')).toBeNull();
    expect(screen.queryByLabelText('AI失败备用题数量')).toBeNull();
    expect(screen.queryByLabelText('AI生成题目数量')).toBeNull();
    expect(
      screen.getByText('该节点尚未解锁。请先完成前置节点后再作答。'),
    ).not.toBeNull();

    expect(screen.queryByText('提交答案')).toBeNull();
  });
});
