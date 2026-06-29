import { useState } from 'react';
import ParticleIntroCanvas from './ParticleIntroCanvas';
import type { UserRole } from '../types/app';
import { useI18n } from '../lib/i18n';

type Props = {
  loading: boolean;
  error: string | null;
  onLogin: (params: { email: string; password: string }) => Promise<void>;
  onRegister: (params: {
    email: string;
    password: string;
    displayName: string;
    role: UserRole;
  }) => Promise<void>;
};

const demoAccounts = [
  { role: 'Teacher', email: 'teacher@example.com', password: 'teacher123' },
  { role: 'Student', email: 'student@example.com', password: 'student123' },
];

function LoginScreen({ loading, error, onLogin, onRegister }: Props) {
  const { ts } = useI18n();
  const isTestEnvironment =
    typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
  const [hasEntered, setHasEntered] = useState(isTestEnvironment);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(demoAccounts[0].email);
  const [password, setPassword] = useState(demoAccounts[0].password);
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('student');

  if (!hasEntered) {
    return (
      <ParticleIntroCanvas
        text={ts('Skill Tree Tracker Pro')}
        hint={ts('click anywhere to enter')}
        onEnter={() => setHasEntered(true)}
      />
    );
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background:
          'radial-gradient(circle at 20% 20%, rgba(191, 214, 191, 0.35), rgba(241, 246, 240, 0) 50%), radial-gradient(circle at 80% 10%, rgba(181, 206, 193, 0.28), rgba(241, 246, 240, 0) 44%), #f3f7f1',
        padding: '24px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          padding: '8px 14px',
        }}
      >
        <div
          style={{
            fontSize: '26px',
            fontWeight: 700,
            color: '#4e645c',
            fontFamily: '"Iowan Old Style", "Palatino Linotype", serif',
            letterSpacing: '0.02em',
          }}
        >
          {ts('Skill Tree Tracker Pro')}
        </div>
        <div style={{ marginTop: '8px', color: '#7f9689', lineHeight: 1.6 }}>
          {authMode === 'login'
            ? ts('使用演示账号登录，进入教师或学生视图。')
            : ts('注册新账号，选择教师或学生身份后即可登录。')}
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (authMode === 'login') {
              void onLogin({ email, password });
              return;
            }

            void onRegister({ email, password, displayName, role });
          }}
          style={{ marginTop: '20px', display: 'grid', gap: '12px' }}
        >
          {authMode === 'register' && (
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder={ts('用户名（不可重复）')}
              style={{
                border: '1px solid #d6e1d8',
                background: 'rgba(255,255,255,0.76)',
                borderRadius: '10px',
                padding: '11px 13px',
                fontFamily: 'inherit',
                fontSize: '14px',
                color: '#4f655d',
              }}
            />
          )}
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email"
            style={{
              border: '1px solid #d6e1d8',
              background: 'rgba(255,255,255,0.76)',
              borderRadius: '10px',
              padding: '11px 13px',
              fontFamily: 'inherit',
              fontSize: '14px',
              color: '#4f655d',
            }}
          />
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            style={{
              border: '1px solid #d6e1d8',
              background: 'rgba(255,255,255,0.76)',
              borderRadius: '10px',
              padding: '11px 13px',
              fontFamily: 'inherit',
              fontSize: '14px',
              color: '#4f655d',
            }}
          />

          {authMode === 'register' && (
            <select
              value={role}
              onChange={(event) => setRole(event.target.value as UserRole)}
              style={{
                border: '1px solid #d6e1d8',
                background: 'rgba(255,255,255,0.76)',
                borderRadius: '10px',
                padding: '11px 13px',
                fontFamily: 'inherit',
                fontSize: '14px',
                color: '#4f655d',
              }}
              >
              <option value="student">{ts('学生')}</option>
              <option value="teacher">{ts('老师')}</option>
            </select>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              border: 'none',
              borderRadius: '10px',
              padding: '11px 12px',
              background: loading ? '#b3c3b8' : '#8ca99c',
              color: '#fbfdf9',
              fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading
              ? authMode === 'login'
                ? ts('登录中...')
                : ts('注册中...')
              : authMode === 'login'
                ? ts('登录')
                : ts('注册')}
          </button>

          <button
            type="button"
            onClick={() => {
              setAuthMode((current) =>
                current === 'login' ? 'register' : 'login',
              );
            }}
            style={{
              border: '1px solid #cbd8cf',
              borderRadius: '10px',
              padding: '10px 12px',
              background: 'rgba(255,255,255,0.55)',
              color: '#5d756b',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {authMode === 'login'
              ? ts('没有账号？去注册')
              : ts('已有账号？返回登录')}
          </button>
        </form>

        {error && (
          <div
            style={{
              marginTop: '14px',
              borderRadius: '8px',
              border: '1px solid #e8c3c8',
              background: '#fbf1f1',
              color: '#b95d66',
              padding: '10px 12px',
              fontSize: '13px',
            }}
          >
            {error}
          </div>
        )}

        {authMode === 'login' && (
          <div style={{ marginTop: '18px', display: 'grid', gap: '8px' }}>
            {demoAccounts.map((account) => (
              <button
                key={account.role}
                type="button"
                onClick={() => {
                  setEmail(account.email);
                  setPassword(account.password);
                }}
                style={{
                  textAlign: 'left',
                  border: '1px solid #d4ded7',
                  borderRadius: '10px',
                  background: 'rgba(247,250,252,0.72)',
                  padding: '11px 13px',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontWeight: 700, color: '#4f655d' }}>
                  {account.role}
                </div>
                <div
                  style={{ fontSize: '13px', color: '#7f9689', marginTop: '4px' }}
                >
                  {account.email} / {account.password}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default LoginScreen;
