import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  useRef,
} from 'react';
import { I18nProvider, useText } from './lib/i18n';
import { localValue, storeLocal } from './lib/storage';
import { ApiError, fetchJson, buildAuthHeaders } from './lib/api';
import { failure, httpClient, type Http } from './lib/http';
import LoginScreen from './components/LoginScreen';
import type { AuthUser, UserRole } from './types/app';
import './features/dashboard/portal.css';

const CourseDashboard = lazy(() => import('./components/CourseDashboard'));
const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ||
  'http://127.0.0.1:3001';
const collabUrl =
  import.meta.env.VITE_HOCUSPOCUS_URL?.trim() ||
  apiBaseUrl.replace(/^http/, 'ws') + '/collab';
const storageKey = 'skill-tree-auth';
type Session = { accessToken: string; user: AuthUser };
type Credentials = {
  email: string;
  password: string;
  displayName?: string;
  role?: UserRole;
};
function cachedToken(): string | null {
  try {
    const raw = localValue(storageKey);
    if (raw) {
      const value = JSON.parse(raw)?.accessToken;
      if (typeof value === 'string' && value) return value;
    }
  } catch {
    storeLocal(storageKey, null);
  }
  return null;
}

function Portal({
  session,
  end,
}: {
  session: Session;
  end: (message?: string) => void;
}) {
  const { accessToken: token, user } = session;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const finish = useCallback(
    (message?: string) => {
      if (!active.current) return;
      active.current = false;
      end(message);
    },
    [end],
  );
  const http = useCallback<Http>(
    (...args) => httpClient(apiBaseUrl, token, finish)(...args),
    [token, finish],
  );
  return (
    <CourseDashboard
      user={user}
      token={token}
      apiBaseUrl={apiBaseUrl}
      collabUrl={collabUrl}
      http={http}
      onLogout={finish}
      onAuthError={finish}
    />
  );
}

function AppContent() {
  const t = useText();
  const [session, setSession] = useState<Session | null>(null);
  const [initial] = useState(cachedToken);
  const [attempt, setAttempt] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const [restoring, setRestoring] = useState(!!initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const end = useCallback((message = '') => {
    setUnavailable(false);
    setSession(null);
    storeLocal(storageKey, null);
    setError(message);
  }, []);
  useEffect(() => {
    if (!initial) return;
    const controller = new AbortController();
    async function restore(token: string) {
      try {
        const user = await fetchJson<AuthUser>(apiBaseUrl + '/auth/me', {
          headers: buildAuthHeaders(token),
          signal: controller.signal,
        });
        if (!controller.signal.aborted)
          setSession({ accessToken: token, user });
      } catch (e) {
        if (!controller.signal.aborted) {
          if (e instanceof ApiError && (e.status === 401 || e.status === 403))
            end('登录已过期 · Session expired');
          else setUnavailable(true);
        }
      } finally {
        if (!controller.signal.aborted) setRestoring(false);
      }
    }
    void restore(initial);
    return () => controller.abort();
  }, [initial, attempt, end]);
  async function authenticate(route: 'login' | 'register', body: Credentials) {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const result = await fetchJson<Session>(apiBaseUrl + '/auth/' + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      storeLocal(storageKey, JSON.stringify(result));
      setSession(result);
    } catch (e) {
      setError(failure(e));
    } finally {
      setLoading(false);
    }
  }
  const pending = (
    <div className="loading-screen" role="status">
      {t('正在载入…', 'Loading…')}
    </div>
  );
  if (restoring) return pending;
  if (unavailable)
    return (
      <main className="st loading-screen stack">
        <h2>{t('暂时无法连接服务器', 'Cannot reach the server')}</h2>
        <p role="alert">
          {t(
            '登录信息仍在本机。连接恢复后可以重试。',
            'Your saved login is still on this device. Retry when the connection returns.',
          )}
        </p>
        <div className="actions">
          <button
            className="primary"
            onClick={() => {
              setRestoring(true);
              setUnavailable(false);
              setAttempt((v) => v + 1);
            }}
          >
            {t('重试', 'Retry')}
          </button>
          <button onClick={() => end()}>{t('退出登录', 'Log Out')}</button>
        </div>
      </main>
    );
  if (!session)
    return (
      <LoginScreen
        error={error}
        loading={loading}
        onLogin={(v) => authenticate('login', v)}
        onRegister={(v) => authenticate('register', v)}
      />
    );
  return (
    <Suspense fallback={pending}>
      <Portal key={session.accessToken} session={session} end={end} />
    </Suspense>
  );
}
export default function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  );
}
