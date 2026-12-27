import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

vi.mock('./components/TreeWorkspace', () => ({
  default: (props: { treeLabel: string; initialAccessMode: string }) => (
    <div data-testid="tree-workspace">
      {props.treeLabel} | {props.initialAccessMode}
    </div>
  ),
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function installFetchMock() {
  let removed = false;
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/auth/login') && method === 'POST') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as {
          email?: string;
        };

        if (payload.email === 'student@example.com') {
          return jsonResponse({
            accessToken: 'student-token',
            user: {
              userId: 'student-1',
              email: 'student@example.com',
              displayName: 'Student',
              role: 'student',
            },
          });
        }

        if (payload.email === 'teacher@example.com') {
          return jsonResponse({
            accessToken: 'teacher-token',
            user: {
              userId: 'teacher-1',
              email: 'teacher@example.com',
              displayName: 'Teacher',
              role: 'teacher',
            },
          });
        }

        return jsonResponse({ message: 'Unsupported demo account' }, 400);
      }

      if (url.endsWith('/learning/overview'))
        return jsonResponse({ trees: [], mistakes: [], recent: [], saved: [] });
      if (url.includes('/analytics'))
        return jsonResponse({
          roster: [],
          groups: [],
          versions: [],
          students: [],
          questions: [],
          nodes: [],
          summary: {},
          groupId: null,
          snapshotId: null,
        });
      if (url.endsWith('/courses') && method === 'GET') {
        if (removed) return jsonResponse([]);
        return jsonResponse([
          {
            id: 'course-1',
            title: 'Software Engineering',
            description: 'SE practice',
            ownerUserId: 'teacher-1',
            status: 'draft',
            officialTreeId: 'official-tree-1',
            officialTree: {
              id: 'official-tree-1',
              title: 'Official Tree',
              description: 'Official track',
              isPublic: true,
              treeType: 'official',
            },
            owner: {
              id: 'teacher-1',
              displayName: 'Teacher',
              email: 'teacher@example.com',
            },
          },
        ]);
      }

      if (url.endsWith('/courses/course-1') && method === 'DELETE') {
        removed = true;
        return jsonResponse({
          deletedCourseId: 'course-1',
          deletedTreeIds: ['official-tree-1'],
        });
      }

      throw new Error(`Unhandled fetch request: ${method} ${url}`);
    });
}

describe('App integration flows', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('supports student login and opens the official tree in readonly mode', async () => {
    installFetchMock();
    render(<App />);

    fireEvent.click(screen.getByText('Student'));
    fireEvent.click(screen.getByRole('button', { name: /登录|Login/ }));

    await screen.findByText('Software Engineering');

    fireEvent.click(screen.getByText(/查看官方树|View Official Tree/));

    await waitFor(() => {
      expect(screen.getByTestId('tree-workspace').textContent).toMatch(
        /官方树|Official Tree/,
      );
      expect(screen.getByTestId('tree-workspace').textContent).toContain(
        'readonly',
      );
    });
  });

  it('lets a teacher delete a course and clears it from the dashboard', async () => {
    const fetchMock = installFetchMock();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<App />);

    fireEvent.click(screen.getByText('Teacher'));
    fireEvent.click(screen.getByRole('button', { name: /登录|Login/ }));

    await screen.findByText('Software Engineering');

    fireEvent.click(await screen.findByText(/教学管理|^Manage$/));
    fireEvent.click(await screen.findByText(/课程设置|^Settings$/));
    fireEvent.click(await screen.findByText(/删除课程|Delete Course/));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/courses/course-1'),
        expect.objectContaining({ method: 'DELETE' }),
      );
      expect(screen.queryByText('Software Engineering')).toBeNull();
    });
    expect(
      screen.getByText(/还没有可显示的课程。|No courses to display yet./),
    ).not.toBeNull();
  });
});
