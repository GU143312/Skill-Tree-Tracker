import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  act,
} from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import App from './App';
import AssessmentPanel from './components/AssessmentPanel';

const json = (x: unknown) =>
  new Response(JSON.stringify(x), {
    headers: { 'Content-Type': 'application/json' },
  });
const user = {
  userId: 'teacher1',
  role: 'teacher' as const,
  email: 'review@example.invalid',
  displayName: 'ReviewTest',
};
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});
it('keeps a restored session signed out across language changes', async () => {
  localStorage.setItem(
    'skill-tree-auth',
    JSON.stringify({ user, accessToken: 'sample' }),
  );
  const events: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const uri = String(input);
    events.push(uri.endsWith('/auth/me') ? 'restore' : 'courses');
    if (uri.endsWith('/auth/me')) return json(user);
    if (uri.endsWith('/courses')) return json([]);
    throw new Error('unexpected request');
  });
  render(<App />);
  const exit = await screen.findByText(/Log Out|退出登录/);
  fireEvent.click(exit);
  expect(localStorage.getItem('skill-tree-auth')).toBeNull();
  const lang = screen.getAllByRole('combobox')[0] as HTMLSelectElement;
  fireEvent.change(lang, {
    target: { value: lang.value === 'en' ? 'zh-CN' : 'en' },
  });
  await act(async () => {});
  expect(screen.queryByText(/Log Out|退出登录/)).toBeNull();
  expect(events.filter((x) => x === 'restore')).toHaveLength(1);
  expect(localStorage.getItem('skill-tree-auth')).toBeNull();
});
it('ignores a late generation response after switching nodes', async () => {
  const q = (id: string) => ({
    id,
    nodeId: id,
    prompt: 'Prompt-' + id,
    options: ['a', 'b', 'c', 'd'],
    difficulty: 'medium',
    status: 'draft',
    generationMode: 'ai',
    createdBy: 'teacher1',
    correctOptionIndex: 1,
  });
  let finish!: (r: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/generate')) return pending;
    if (url.endsWith('/assessments'))
      return json(url.includes('/A/') ? [] : [q('B')]);
    throw new Error('unexpected request');
  });
  const show = (id: string) => (
    <AssessmentPanel
      apiBaseUrl="http://127.0.0.1:3001"
      authToken="sample"
      currentUser={user}
      node={{ id, label: 'Topic-' + id, status: 'available' }}
    />
  );
  const panel = render(show('A'));
  await waitFor(() =>
    expect((screen.getByText('生成题目') as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(screen.getByText('生成题目'));
  expect(
    f.mock.calls.some(([url]) =>
      String(url).endsWith('/A/assessments/generate'),
    ),
  ).toBeTruthy();
  panel.rerender(show('B'));
  await screen.findByText(/Prompt-B/);
  await act(async () => {
    finish(json({ questions: [q('A')], generationMode: 'ai' }));
  });
  expect(screen.getByText(/Prompt-B/)).toBeTruthy();
  expect(screen.queryByText(/Prompt-A/)).toBeNull();
});

it('removes the submit button right after mastery without re-selecting the node', async () => {
  const item = {
    id: 'q',
    nodeId: 'n',
    status: 'approved',
    options: ['a', 'b', 'c', 'd'],
    prompt: 'One?',
  };
  const f = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(json([item]))
    .mockResolvedValueOnce(json({ nodeStatus: 'mastered', isCorrect: true }));
  const changed = vi.fn().mockResolvedValue(undefined);
  render(
    <AssessmentPanel
      apiBaseUrl="http://127.0.0.1"
      authToken="sample"
      currentUser={{ ...user, role: 'student' }}
      node={{ id: 'n', label: 'Topic', status: 'available' }}
      onChanged={changed}
    />,
  );
  fireEvent.click((await screen.findAllByRole('radio'))[0]);
  fireEvent.click(screen.getByText('提交答案'));
  await screen.findByText(/已掌握，无需重复/);
  expect(screen.queryByText('提交答案')).toBeNull();
  expect(changed).toHaveBeenCalledWith(false);
  expect(f).toHaveBeenCalledTimes(2);
});

it('keeps credentials after a temporary connection failure and retries explicitly', async () => {
  const saved = JSON.stringify({ user, accessToken: 'cached' });
  localStorage.setItem('skill-tree-auth', saved);
  const api = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(json(user))
    .mockImplementation(async () => json([]));
  render(<App />);
  const again = await screen.findByRole('button', { name: /Retry|重试/ });
  expect(localStorage.getItem('skill-tree-auth')).toBe(saved);
  fireEvent.click(again);
  await screen.findByRole('button', { name: /Log Out|退出登录/ });
  expect(
    api.mock.calls.filter(([path]) => String(path).endsWith('/auth/me')),
  ).toHaveLength(2);
  expect(localStorage.getItem('skill-tree-auth')).toBe(saved);
});
it('clears expired credentials when the server rejects the session', async () => {
  localStorage.setItem(
    'skill-tree-auth',
    JSON.stringify({ user, accessToken: 'invalid' }),
  );
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('{}', { status: 401 }),
  );
  render(<App />);
  await screen.findByText(/Session expired/);
  expect(localStorage.getItem('skill-tree-auth')).toBeNull();
  expect(screen.queryByRole('button', { name: /Retry|重试/ })).toBeNull();
});
it('can log in when persistent browser storage is unavailable', async () => {
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('disabled');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('disabled');
  });
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(json({ user, accessToken: 'in-memory' }))
    .mockImplementation(async () => json([]));
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /Teacher|教师示例/ }));
  fireEvent.click(screen.getByRole('button', { name: /Login|登录/ }));
  await screen.findByRole('button', { name: /Log Out|退出登录/ });
  expect(get).toHaveBeenCalled();
});
