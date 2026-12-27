import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import LoginScreen from './components/LoginScreen';
import CourseDashboard from './components/CourseDashboard';
const TreeWorkspace = lazy(() => import('./components/TreeWorkspace'));
import LanguageSwitcher from './components/LanguageSwitcher';
import { ApiError, buildAuthHeaders, fetchJson } from './lib/api';
import { I18nProvider, useI18n } from './lib/i18n';
import type {
  AuthUser,
  CourseSummary,
  StudentOfficialEditPermission,
  UserRole,
} from './types/app';

const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://127.0.0.1:3001';

function resolveDefaultCollabUrl(baseUrl: string) {
  try {
    const url = new URL(baseUrl);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.pathname = '/collab';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return 'ws://127.0.0.1:3002';
  }
}

const collabUrl =
  import.meta.env.VITE_HOCUSPOCUS_URL?.trim() ||
  resolveDefaultCollabUrl(apiBaseUrl);
const AUTH_STORAGE_KEY = 'skill-tree-auth';

type LoginResult = {
  accessToken: string;
  user: AuthUser;
};

type PersistedAuthState = {
  accessToken: string;
  user: AuthUser;
};

type WorkspaceSelection = {
  course: CourseSummary;
  treeId: string;
  treeLabel: string;
  initialAccessMode: 'readonly' | 'editable';
};

function loadPersistedAuth(): PersistedAuthState | null {
  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) return null;

  try {
    return JSON.parse(raw) as PersistedAuthState;
  } catch {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}

function AppContent() {
  const { ts } = useI18n();
  const persistedAuth = useMemo(loadPersistedAuth, []);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(Boolean(persistedAuth));
  const [authError, setAuthError] = useState<string | null>(null);
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(false);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const [selectedWorkspace, setSelectedWorkspace] =
    useState<WorkspaceSelection | null>(null);
  const [permissionsCourseId, setPermissionsCourseId] = useState<string | null>(
    null,
  );
  const [permissions, setPermissions] = useState<
    StudentOfficialEditPermission[]
  >([]);
  const [permissionsLoading, setPermissionsLoading] = useState(false);

  const generation = useRef(0);
  const persistAuth = useCallback((nextAuth: PersistedAuthState | null) => {
    if (!nextAuth) {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
      return;
    }

    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextAuth));
  }, []);

  const handleLogout = useCallback(() => {
    generation.current++;
    setAuthLoading(false);
    setAccessToken(null);
    setUser(null);
    setCourses([]);
    setSelectedWorkspace(null);
    setPermissionsCourseId(null);
    setPermissions([]);
    setCoursesError(null);
    persistAuth(null);
  }, [persistAuth]);

  const handleAuthError = useCallback(
    (message: string) => {
      setAuthError(message);
      handleLogout();
    },
    [handleLogout],
  );

  const refreshCourses = useCallback(async () => {
    if (!accessToken) return;

    const current = generation.current;
    setCoursesLoading(true);
    setCoursesError(null);
    try {
      const nextCourses = await fetchJson<CourseSummary[]>(
        `${apiBaseUrl}/courses`,
        {
          headers: buildAuthHeaders(accessToken),
        },
      );
      if (current !== generation.current) return;
      setCourses(nextCourses);
      setSelectedWorkspace((currentSelected) => {
        if (!currentSelected) return currentSelected;
        const refreshedCourse = nextCourses.find(
          (course) => course.id === currentSelected.course.id,
        );
        if (!refreshedCourse) return null;
        return {
          ...currentSelected,
          course: refreshedCourse,
        };
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        handleAuthError(ts('登录状态已失效，请重新登录。'));
        return;
      }

      setCoursesError(error instanceof Error ? error.message : String(error));
    } finally {
      setCoursesLoading(false);
    }
  }, [accessToken, handleAuthError, ts]);

  useEffect(() => {
    const restoredAuth = persistedAuth;
    if (!restoredAuth?.accessToken) {
      setAuthLoading(false);
      return;
    }
    const restoredToken = restoredAuth.accessToken;
    const current = generation.current;

    let cancelled = false;

    async function restoreAuth() {
      try {
        const restoredUser = await fetchJson<AuthUser>(
          `${apiBaseUrl}/auth/me`,
          {
            headers: buildAuthHeaders(restoredToken),
          },
        );

        if (cancelled || current !== generation.current) return;

        setAccessToken(restoredToken);
        setUser(restoredUser);
        persistAuth({
          accessToken: restoredToken,
          user: restoredUser,
        });
      } catch {
        if (cancelled || current !== generation.current) return;
        handleLogout();
        setAuthError('登录已过期 · Session expired');
      } finally {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    }

    void restoreAuth();

    return () => {
      cancelled = true;
    };
  }, [handleLogout, persistAuth, persistedAuth]);

  useEffect(() => {
    if (!accessToken || !user) return;
    void refreshCourses();
  }, [accessToken, user, refreshCourses]);

  const handleLogin = useCallback(
    async ({ email, password }: { email: string; password: string }) => {
      setAuthLoading(true);
      setAuthError(null);

      try {
        const result = await fetchJson<LoginResult>(
          `${apiBaseUrl}/auth/login`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
          },
        );

        setAccessToken(result.accessToken);
        setUser(result.user);
        persistAuth({
          accessToken: result.accessToken,
          user: result.user,
        });
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : String(error));
      } finally {
        setAuthLoading(false);
      }
    },
    [persistAuth],
  );

  const handleRegister = useCallback(
    async (params: {
      email: string;
      password: string;
      displayName: string;
      role: UserRole;
    }) => {
      setAuthLoading(true);
      setAuthError(null);

      try {
        const result = await fetchJson<LoginResult>(
          `${apiBaseUrl}/auth/register`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(params),
          },
        );

        setAccessToken(result.accessToken);
        setUser(result.user);
        persistAuth({
          accessToken: result.accessToken,
          user: result.user,
        });
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : String(error));
      } finally {
        setAuthLoading(false);
      }
    },
    [persistAuth],
  );

  const handleCreateCourse = useCallback(
    async (params: { title: string; description?: string }) => {
      if (!accessToken) {
        throw new Error(ts('缺少登录态，请重新登录。'));
      }

      let createdCourse: CourseSummary;
      try {
        createdCourse = await fetchJson<CourseSummary>(
          `${apiBaseUrl}/courses`,
          {
            method: 'POST',
            headers: buildAuthHeaders(accessToken, {
              'Content-Type': 'application/json',
            }),
            body: JSON.stringify(params),
          },
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          handleAuthError(ts('登录状态已失效，请重新登录。'));
        }
        throw error;
      }

      setCourses((currentCourses) => [createdCourse, ...currentCourses]);
      setSelectedWorkspace({
        course: createdCourse,
        treeId: createdCourse.officialTree.id,
        treeLabel: ts('官方树'),
        initialAccessMode: 'editable',
      });
    },
    [accessToken, handleAuthError, ts],
  );

  const handleOpenOfficialTree = useCallback(
    (course: CourseSummary) => {
      const isTeacher = user?.role === 'teacher';
      const isStudent = user?.role === 'student';
      const canEditAsStudent = Boolean(course.canEditOfficialTree);

      setSelectedWorkspace({
        course,
        treeId: course.officialTree.id,
        treeLabel:
          isStudent && canEditAsStudent
            ? ts('官方树 · 已授权编辑')
            : ts('官方树'),
        initialAccessMode:
          isTeacher || canEditAsStudent ? 'editable' : 'readonly',
      });
    },
    [ts, user?.role],
  );

  const handleDeleteCourse = useCallback(
    async (course: CourseSummary) => {
      if (!accessToken) {
        throw new Error(ts('缺少登录态，请重新登录。'));
      }

      try {
        await fetchJson<{ deletedCourseId: string; deletedTreeIds: string[] }>(
          `${apiBaseUrl}/courses/${course.id}`,
          {
            method: 'DELETE',
            headers: buildAuthHeaders(accessToken),
          },
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          handleAuthError(ts('登录状态已失效，请重新登录。'));
        }
        throw error;
      }

      setCourses((currentCourses) =>
        currentCourses.filter(
          (currentCourse) => currentCourse.id !== course.id,
        ),
      );
      setSelectedWorkspace((currentSelected) =>
        currentSelected?.course.id === course.id ? null : currentSelected,
      );
      if (permissionsCourseId === course.id) {
        setPermissionsCourseId(null);
        setPermissions([]);
      }
    },
    [accessToken, handleAuthError, permissionsCourseId, ts],
  );

  const handleLoadPermissions = useCallback(
    async (course: CourseSummary) => {
      if (!accessToken) {
        throw new Error(ts('缺少登录态，请重新登录。'));
      }

      setPermissionsLoading(true);
      try {
        const nextPermissions = await fetchJson<
          StudentOfficialEditPermission[]
        >(`${apiBaseUrl}/courses/${course.id}/students`, {
          headers: buildAuthHeaders(accessToken),
        });
        setPermissionsCourseId(course.id);
        setPermissions(nextPermissions);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          handleAuthError(ts('登录状态已失效，请重新登录。'));
        }
        throw error;
      } finally {
        setPermissionsLoading(false);
      }
    },
    [accessToken, handleAuthError, ts],
  );

  const handleSetOfficialEditPermission = useCallback(
    async (
      course: CourseSummary,
      studentUserId: string,
      canEditOfficialTree: boolean,
    ) => {
      if (!accessToken) {
        throw new Error(ts('缺少登录态，请重新登录。'));
      }

      try {
        const updatedPermission =
          await fetchJson<StudentOfficialEditPermission>(
            `${apiBaseUrl}/courses/${course.id}/students/${studentUserId}/official-edit`,
            {
              method: 'PATCH',
              headers: buildAuthHeaders(accessToken, {
                'Content-Type': 'application/json',
              }),
              body: JSON.stringify({ canEditOfficialTree }),
            },
          );
        setPermissions((currentPermissions) =>
          currentPermissions.map((permission) =>
            permission.studentUserId === studentUserId
              ? updatedPermission
              : permission,
          ),
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          handleAuthError(ts('登录状态已失效，请重新登录。'));
        }
        throw error;
      }
    },
    [accessToken, handleAuthError, ts],
  );

  if (!user || !accessToken) {
    return (
      <>
        <LanguageSwitcher />
        <LoginScreen
          loading={authLoading}
          error={authError}
          onLogin={handleLogin}
          onRegister={handleRegister}
        />
      </>
    );
  }

  if (selectedWorkspace) {
    return (
      <Suspense
        fallback={
          <div className="loading-screen" role="status">
            Loading…
          </div>
        }
      >
        <TreeWorkspace
          key={selectedWorkspace.treeId}
          apiBaseUrl={apiBaseUrl}
          collabUrl={collabUrl}
          token={accessToken}
          user={user}
          course={selectedWorkspace.course}
          treeId={selectedWorkspace.treeId}
          treeLabel={selectedWorkspace.treeLabel}
          initialAccessMode={selectedWorkspace.initialAccessMode}
          onBack={() => {
            setSelectedWorkspace(null);
            void refreshCourses();
          }}
          onAuthError={handleAuthError}
        />
      </Suspense>
    );
  }

  return (
    <CourseDashboard
      user={user}
      courses={courses}
      loading={coursesLoading}
      error={coursesError}
      permissionsCourseId={permissionsCourseId}
      permissions={permissions}
      permissionsLoading={permissionsLoading}
      onRefresh={refreshCourses}
      onLogout={handleLogout}
      onOpenOfficialTree={handleOpenOfficialTree}
      onCreateCourse={handleCreateCourse}
      onChangeStatus={async (course, status) => {
        try {
          const saved = await fetchJson<CourseSummary>(
            `${apiBaseUrl}/courses/${course.id}/status`,
            {
              method: 'PATCH',
              headers: buildAuthHeaders(accessToken, {
                'Content-Type': 'application/json',
              }),
              body: JSON.stringify({ status }),
            },
          );
          setCourses((current) =>
            current.map((c) => (c.id === saved.id ? saved : c)),
          );
        } catch (error) {
          if (error instanceof ApiError && error.status === 401)
            handleAuthError(ts('登录状态已失效，请重新登录。'));
          else
            setCoursesError(
              error instanceof Error ? error.message : String(error),
            );
        }
      }}
      onDeleteCourse={handleDeleteCourse}
      onLoadPermissions={handleLoadPermissions}
      onSetOfficialEditPermission={handleSetOfficialEditPermission}
    />
  );
}

function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  );
}

export default App;
