import type { ReactNode } from 'react';
import Brand from '../../components/Brand';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import Icon, { type IconName } from '../../components/Icon';
import type { AuthUser } from '../../types/app';
import { useText } from '../../lib/i18n';

export type Tab = 'courses' | 'plans' | 'mistakes' | 'notes';
type Props = {
  user: AuthUser;
  active: Tab;
  managed?: boolean;
  select: (tab: Tab) => void;
  onLogout: () => void;
  refresh: () => void;
  count: number;
  loading: boolean;
  children: ReactNode;
};

export default function Shell({
  user,
  active,
  managed,
  select,
  onLogout,
  refresh,
  count,
  loading,
  children,
}: Props) {
  const t = useText();
  const teacher = user.role === 'teacher';
  const entries: { id: Tab; label: string; icon: IconName }[] = [
    { id: 'courses', icon: 'book', label: t('我的课程', 'Courses') },
    { id: 'plans', icon: 'route', label: t('个人路径', 'Personal paths') },
    { id: 'mistakes', icon: 'review', label: t('错题本', 'Mistakes') },
    { id: 'notes', icon: 'note', label: t('笔记与收藏', 'Notes & saves') },
  ];
  return (
    <div className="st portal">
      <header className="portal-header">
        <Brand />
        <nav className="row" aria-label={t('主导航', 'Navigation')}>
          {entries.slice(0, teacher ? 1 : 4).map((entry) => (
            <button
              key={entry.id}
              aria-current={
                active === entry.id && !managed ? 'page' : undefined
              }
              onClick={() => select(entry.id)}
            >
              <Icon name={entry.icon} />
              {entry.label}
              {entry.id === 'mistakes' && count > 0 && (
                <span className="count">{count}</span>
              )}
            </button>
          ))}
          {managed && (
            <span className="management-crumb">
              / {t('教学管理', 'Teaching')}
            </span>
          )}
        </nav>
        <div className="row account">
          <button
            className="refresh"
            title={t('刷新', 'Refresh')}
            aria-label={t('刷新', 'Refresh')}
            disabled={loading}
            onClick={refresh}
          >
            <Icon name="refresh" />
          </button>
          <LanguageSwitcher />
          <span className="avatar" aria-hidden="true">
            {user.displayName.slice(0, 1).toUpperCase()}
          </span>
          <div className="identity">
            <b>{user.displayName}</b>
            <small>
              {teacher ? t('教师', 'Teacher') : t('学生', 'Student')}
            </small>
          </div>
          <button
            className="logout"
            onClick={() => onLogout()}
            aria-label={t('退出登录', 'Log Out')}
            title={t('退出登录', 'Log Out')}
          >
            <Icon name="logout" />
            <span>{t('退出登录', 'Log Out')}</span>
          </button>
        </div>
      </header>
      <main className="portal-main">{children}</main>
    </div>
  );
}
