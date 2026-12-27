import {
  Activity,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { Http } from '../lib/http';
import { failure } from '../lib/http';
import { useText } from '../lib/i18n';
import type { AuthUser, CourseSummary } from '../types/app';
import type { WorkspaceProps } from '../lib/treeApi';
import Shell, { type Tab } from '../features/dashboard/Shell';
import {
  emptyOverview,
  type Overview,
  type OpenTree,
} from '../features/learning/types';
const TeacherHome = lazy(() => import('../features/teaching/TeacherHome'));
const Studio = lazy(() => import('../features/design/Studio'));
const StudentHome = lazy(() => import('../features/learning/StudentHome'));
const Classroom = lazy(() => import('../features/teaching/Classroom'));
const TreeWorkspace = lazy(() => import('./TreeWorkspace'));

type Props = {
  user: AuthUser;
  http: Http;
  apiBaseUrl: string;
  collabUrl: string;
  token: string;
  onLogout: () => void;
  onAuthError: (message: string) => void;
};
type Selection = Pick<
  WorkspaceProps,
  | 'course'
  | 'treeId'
  | 'initialNodeId'
  | 'initialQuestionId'
  | 'showVersions'
  | 'review'
>;

export default function CourseDashboard({
  http,
  user,
  apiBaseUrl,
  collabUrl,
  token,
  onLogout,
  onAuthError,
}: Props) {
  const t = useText();
  const teacher = user.role === 'teacher';
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [overview, setOverview] = useState<Overview>(emptyOverview);
  const [tab, setTab] = useState<Tab>('courses');
  const [reviewTree, setReviewTree] = useState<string>();
  const [managed, setManaged] = useState<string>();
  const [designer, setDesigner] = useState<{
    id: string;
    key?: string;
    item?: import('../features/design/types').ItemTarget;
  }>();
  function design(
    id: string,
    key?: string,
    item?: import('../features/design/types').ItemTarget,
  ) {
    previous.current = {
      y: window.scrollY,
      focus:
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null,
    };
    setDesigner({ id, key, item });
    window.scrollTo({ top: 0 });
  }
  const [workspace, setWorkspace] = useState<Selection>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const requests = useRef(0);
  const refresh = useCallback(async () => {
    const seq = ++requests.current;
    setLoading(true);
    setError('');
    try {
      const results = await Promise.allSettled([
        http<CourseSummary[]>('/courses'),
        teacher
          ? Promise.resolve(emptyOverview)
          : http<Overview>('/learning/overview'),
      ]);
      if (seq !== requests.current) return;
      const [catalog, learning] = results;
      setCourses(catalog.status === 'fulfilled' ? catalog.value : []);
      setOverview(
        learning.status === 'fulfilled' ? learning.value : emptyOverview,
      );
      if (catalog.status === 'rejected') throw catalog.reason;
      if (learning.status === 'rejected') throw learning.reason;
    } catch (e) {
      if (seq === requests.current) setError(failure(e));
    } finally {
      if (seq === requests.current) setLoading(false);
    }
  }, [teacher, http]);
  useEffect(() => {
    let current = true;
    queueMicrotask(() => {
      if (current) void refresh();
    });
    return () => {
      current = false;
    };
  }, [refresh]);
  const previous = useRef<{ y: number; focus: HTMLElement | null }>({
    y: 0,
    focus: null,
  });
  const open: OpenTree = (course, options = {}) => {
    previous.current = {
      y: window.scrollY,
      focus:
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null,
    };
    setWorkspace({
      course,
      treeId: options.treeId ?? course.officialTreeId,
      initialNodeId: options.nodeId,
      initialQuestionId: options.questionId,
      showVersions: options.versions,
      review: options.review,
    });
  };
  const pending = (
    <div className="loading-screen" role="status">
      {t('正在载入…', 'Loading…')}
    </div>
  );
  function backToDashboard() {
    setWorkspace(undefined);
    void refresh();
    requestAnimationFrame(() => {
      const { y, focus } = previous.current;
      if (y) window.scrollTo({ top: y });
      if (focus?.isConnected) focus.focus({ preventScroll: true });
    });
  }
  function renderWorkspace(workspace: Selection) {
    const personal = workspace.treeId !== workspace.course.officialTreeId;
    const editable =
      teacher || personal || workspace.course.canEditOfficialTree;
    return (
      <Suspense fallback={pending}>
        <TreeWorkspace
          key={workspace.treeId}
          {...workspace}
          apiBaseUrl={apiBaseUrl}
          collabUrl={collabUrl}
          token={token}
          user={user}
          treeLabel={
            personal
              ? t('个人路径', 'Personal path')
              : t('官方树', 'Official Tree')
          }
          initialAccessMode={editable ? 'editable' : 'readonly'}
          onAuthError={onAuthError}
          onBack={backToDashboard}
          onDesign={
            teacher && !personal
              ? (key) => {
                  setWorkspace(undefined);
                  design(workspace.course.id, key);
                }
              : undefined
          }
        />
      </Suspense>
    );
  }
  const selected = courses.find((c) => c.id === managed);
  function select(next: Tab, treeId?: string) {
    setTab(next);
    setReviewTree(next === 'mistakes' ? treeId : undefined);
    setManaged(undefined);
    if (window.scrollY) window.scrollTo({ top: 0 });
  }
  return (
    <>
      {workspace && renderWorkspace(workspace)}
      {designer && teacher && (
        <Suspense fallback={pending}>
          <Studio
            key={designer.id}
            http={http}
            courseId={designer.id}
            sourceKey={courses.find((c) => c.id === designer.id)?.sourceKey}
            title={courses.find((c) => c.id === designer.id)?.title ?? ''}
            userId={user.userId}
            focusKey={designer.key}
            focusItem={designer.item}
            onExit={() => {
              setDesigner(undefined);
              setReload((v) => v + 1);
              backToDashboard();
            }}
          />
        </Suspense>
      )}
      <Activity mode={workspace || designer ? 'hidden' : 'visible'}>
        <Shell
          user={user}
          active={tab}
          managed={!!selected}
          select={select}
          loading={loading}
          onLogout={onLogout}
          count={overview.mistakes.filter((m) => !m.resolved).length}
          refresh={() => {
            void refresh();
            setReload((k) => k + 1);
          }}
        >
          {error && (
            <div className="alert row spread" role="alert">
              {error}
              <button onClick={() => void refresh()}>
                {t('重试', 'Retry')}
              </button>
            </div>
          )}
          <Suspense fallback={pending}>
            {loading && !courses.length && !overview.trees.length ? (
              pending
            ) : teacher ? (
              selected ? (
                <Classroom
                  design={design}
                  key={selected.id}
                  course={selected}
                  http={http}
                  onBack={() => {
                    setManaged(undefined);
                    void refresh();
                  }}
                  open={open}
                  refresh={refresh}
                  reloadKey={reload}
                />
              ) : (
                <TeacherHome
                  design={design}
                  http={http}
                  courses={courses}
                  refresh={refresh}
                  open={open}
                  manage={setManaged}
                />
              )
            ) : (
              <StudentHome
                key={tab + ':' + (reviewTree ?? '')}
                reviewTree={reviewTree}
                tab={tab}
                select={select}
                http={http}
                courses={courses}
                overview={overview}
                open={open}
                refresh={refresh}
              />
            )}
          </Suspense>
        </Shell>
      </Activity>
    </>
  );
}
