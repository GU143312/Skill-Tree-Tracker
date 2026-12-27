import { lazy, Suspense, useState } from 'react';
import type { UserRole } from '../types/app';
import { useText } from '../lib/i18n';
import LanguageSwitcher from './LanguageSwitcher';
import Brand from './Brand';
import Icon from './Icon';
import BranchArt from '../features/dashboard/BranchArt';
const Intro = lazy(() => import('./ParticleIntroCanvas'));

type Login = { email: string; password: string };
type Props = {
  loading: boolean;
  error: string | null;
  onLogin: (value: Login) => Promise<void>;
  onRegister: (
    params: Login & { displayName: string; role: UserRole },
  ) => Promise<void>;
};
const demoAccounts = [
  { title: 'Student', email: 'student@example.com', password: 'student123' },
  { title: 'Teacher', email: 'teacher@example.com', password: 'teacher123' },
];
export default function LoginScreen({
  loading,
  error,
  onLogin,
  onRegister,
}: Props) {
  const t = useText();
  const [intro, setIntro] = useState(false);
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('student');
  const demo = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  if (intro)
    return (
      <div className="intro">
        <Suspense
          fallback={<div className="loading-screen">Skill Tree Tracker</div>}
        >
          <Intro
            text="Skill Tree Tracker"
            hint={t('点击进入', 'Click to enter')}
            onEnter={() => setIntro(false)}
          />
        </Suspense>
        <button onClick={() => setIntro(false)}>{t('跳过', 'Skip')}</button>
      </div>
    );
  return (
    <main className="st login-page">
      <header className="row spread">
        <Brand />
        <LanguageSwitcher />
      </header>
      <div className="login-grid">
        <section className="welcome">
          <div className="eyebrow">SKILL TREE TRACKER</div>
          <h1>{t('下一步，学什么？', 'What will you learn next?')}</h1>
          <p>
            {t(
              '从第一个知识点到独立完成项目。看清先修关系，记录每一次进步。',
              'Follow prerequisites, check your understanding and keep a personal record as you build toward a project.',
            )}
          </p>
          <BranchArt />
          <button className="intro-button" onClick={() => setIntro(true)}>
            {t('播放开场动画', 'Play introduction')} <Icon name="arrow" />
          </button>
        </section>
        <section className="login-form stack">
          <div className="stack compact">
            <h2>
              {register
                ? t('创建账号', 'Create an account')
                : t('欢迎回来', 'Welcome back')}
            </h2>
            <p className="muted">
              {register
                ? t(
                    '选择你的身份，开始使用技能树。',
                    'Choose how you’ll use Skill Tree Tracker.',
                  )
                : t(
                    '登录后继续你的学习或教学工作。',
                    'Sign in to continue learning or teaching.',
                  )}
            </p>
          </div>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const account = { email: email.trim(), password };
              if (register)
                void onRegister({
                  ...account,
                  displayName: displayName.trim(),
                  role,
                });
              else void onLogin(account);
            }}
          >
            <fieldset className="plain stack" disabled={loading}>
              {register && (
                <>
                  <label>
                    {t('显示名称', 'Display name')}
                    <input
                      autoComplete="nickname"
                      required
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                    />
                  </label>
                  <label>
                    {t('账号身份', 'Account type')}
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                    >
                      <option value="student">{t('学生', 'Student')}</option>
                      <option value="teacher">{t('教师', 'Teacher')}</option>
                    </select>
                  </label>
                </>
              )}
              <label>
                {t('邮箱', 'Email')}
                <input
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  maxLength={255}
                  placeholder="name@example.com"
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label>
                {t('密码', 'Password')}
                <input
                  type="password"
                  autoComplete={register ? 'new-password' : 'current-password'}
                  required
                  minLength={register ? 6 : 1}
                  maxLength={128}
                  placeholder={
                    register
                      ? t('至少 6 位', 'At least 6 characters')
                      : '••••••••'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {error && (
                <div className="alert" role="alert">
                  {error}
                </div>
              )}
              <button className="primary wide" type="submit">
                {loading
                  ? t('请稍候…', 'Please wait…')
                  : register
                    ? t('注册', 'Register')
                    : t('登录', 'Login')}
                <Icon name="next" />
              </button>
            </fieldset>
          </form>
          <button
            className="link"
            disabled={loading}
            onClick={() => {
              setRegister(!register);
              setPassword('');
              setEmail('');
            }}
          >
            {register
              ? t('已有账号？返回登录', 'Already registered? Sign in')
              : t('还没有账号？创建账号', 'New here? Create an account')}
          </button>
          {!register && demo && (
            <div className="demo stack compact">
              <small>
                {t(
                  '本地示例账号 · 需先初始化示例课程',
                  'Local demo · requires the sample course',
                )}
              </small>
              <div className="row">
                {demoAccounts.map((a, i) => (
                  <button
                    key={a.title}
                    disabled={loading}
                    onClick={() => {
                      setEmail(a.email);
                      setPassword(a.password);
                    }}
                  >
                    <Icon name={i ? 'people' : 'book'} />
                    {t(i ? '教师示例' : '学生示例', a.title)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
