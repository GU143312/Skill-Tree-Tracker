import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, it, vi, expect } from 'vitest';
import CourseDashboard from './CourseDashboard';
import type { Http } from '../lib/http';
import { emptyOverview } from '../features/learning/types';

vi.mock('./TreeWorkspace', () => ({
  default: ({
    treeId,
    initialNodeId,
  }: {
    treeId: string;
    initialNodeId?: string;
  }) => (
    <section>
      Workspace {treeId} {initialNodeId}
    </section>
  ),
}));
const course = {
  id: 'c',
  officialTreeId: 'tree',
  title: 'Gardening',
  status: 'published',
  officialTree: { id: 'tree', title: 'Gardening' },
};
const report = {
  groups: [],
  roster: [
    { displayName: 'May', studentUserId: 's', email: 'student@example.test' },
  ],
  versions: [],
  students: [],
  nodes: [],
  questions: [],
  groupId: null,
  snapshotId: null,
  summary: { learners: 0, firstTotal: 0 },
};
function mount(role: 'teacher' | 'student', withMistakes = false) {
  let deleted = false;
  const http = vi.fn(async (path: string, method?: string) => {
    if (method === 'DELETE') {
      deleted = true;
      return {};
    }
    if (path.endsWith('/analytics')) return report;
    if (path === '/courses') return deleted ? [] : [course];
    if (path === '/learning/overview')
      return {
        ...emptyOverview,
        mistakes: withMistakes
          ? ['tree', 'other'].map((treeId, i) => ({
              treeId,
              treeTitle: i ? 'Water' : 'Gardening',
              courseId: 'c' + i,
              nodeId: 'node' + i,
              title: 'Lesson ' + i,
              questionId: 'q' + i,
              prompt: i ? 'Which river?' : 'Which plant?',
              failures: 1,
              locked: false,
              resolved: false,
              lastWrongAt: '2026-03-10T00:00:00Z',
            }))
          : [],
        trees: [
          {
            treeType: 'official',
            treeId: 'tree',
            courseId: 'c',
            title: 'Gardening',
            unresolved: withMistakes ? 1 : 0,
            next: { id: 'n1', title: 'Plants' },
          },
        ],
      };
    if (path.endsWith('/fork')) return { id: 'personal' };
    return {};
  });
  const user = {
    userId: 'u',
    displayName: 'Case',
    email: 'test@example.test',
    role,
  };
  render(
    <CourseDashboard
      user={user}
      token="t"
      http={http as Http}
      apiBaseUrl=""
      collabUrl=""
      onLogout={vi.fn()}
      onAuthError={vi.fn()}
    />,
  );
  return http;
}

describe('Course dashboard roles', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  it('opens class management and lets the teacher grant editing', async () => {
    const http = mount('teacher');
    expect(await screen.findByText('新建课程')).toBeTruthy();
    fireEvent.click(await screen.findByText('教学管理'));
    fireEvent.click(await screen.findByText('班级与名单'));
    fireEvent.click(await screen.findByLabelText('可编辑官方树'));
    await waitFor(() =>
      expect(http).toHaveBeenCalledWith(
        '/courses/c/students/s/official-edit',
        'PATCH',
        { canEditOfficialTree: true },
      ),
    );
  });
  it('opens the official tree without showing teacher controls', async () => {
    mount('student');
    fireEvent.click(await screen.findByText('查看官方树'));
    expect(await screen.findByText(/Workspace tree/)).toBeTruthy();
    expect(screen.queryByText('教学管理')).toBeNull();
    expect(screen.queryByText('删除课程')).toBeNull();
  });
  it('opens the recommended lesson from the learning banner', async () => {
    mount('student');
    fireEvent.click(await screen.findByText('开始学习'));
    expect(await screen.findByText(/Workspace tree n1/)).toBeTruthy();
  });
  it('uses the featured course for retries while the navigation count covers every course', async () => {
    mount('student', true);
    const retry = await screen.findByRole('button', { name: '本课待重练 · 1' });
    const all = screen.getByRole('button', { name: /错题本\s*2/ });
    fireEvent.click(retry);
    expect(await screen.findByText('Which plant?')).toBeTruthy();
    expect(screen.queryByText('Which river?')).toBeNull();
    expect(
      (screen.getByLabelText('按课程筛选') as HTMLSelectElement).value,
    ).toBe('tree');
    fireEvent.click(all);
    expect(await screen.findByText('Which river?')).toBeTruthy();
    expect(screen.getByText('Which plant?')).toBeTruthy();
    expect(
      (screen.getByLabelText('按课程筛选') as HTMLSelectElement).value,
    ).toBe('');
  });
  it('opens a separate personal plan', async () => {
    const http = mount('student');
    fireEvent.click(await screen.findByText('创建个人路径'));
    expect(await screen.findByText(/Workspace personal/)).toBeTruthy();
    expect(http).toHaveBeenCalledWith('/courses/c/fork', 'POST', {});
  });
  it.each([true, false])(
    'honors course deletion confirmation %s',
    async (confirm) => {
      const http = mount('teacher');
      const ask = vi.spyOn(window, 'confirm').mockReturnValue(confirm);
      fireEvent.click(await screen.findByText('教学管理'));
      fireEvent.click(await screen.findByText('课程设置'));
      fireEvent.click(await screen.findByText('删除课程'));
      expect(ask).toHaveBeenCalledWith(expect.stringContaining('Gardening'));
      if (confirm) {
        expect(await screen.findByText('还没有可显示的课程。')).toBeTruthy();
        expect(http).toHaveBeenCalledWith('/courses/c', 'DELETE');
      } else expect(http).not.toHaveBeenCalledWith('/courses/c', 'DELETE');
    },
  );
});
